import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';

if (!process.env.CRM_TEST_SCHEMA || !process.env.TEST_DATABASE_URL) {
  throw new Error('Run backend tests with npm test to use an isolated PostgreSQL schema.');
}
const secret = randomBytes(32).toString('hex');
const port = 51000 + Math.floor(Math.random()*3000);
const env = {...process.env, NODE_ENV:'test', PORT:String(port), WEBSITE_LEAD_API_KEY:secret};
const seed = spawnSync(process.execPath,['--import','tsx','src/database/seeds/seed.ts'],{env,encoding:'utf8',windowsHide:true});
assert.equal(seed.status,0,seed.stderr);
const child = spawn(process.execPath,['--import','tsx','src/server.ts'],{env,stdio:['ignore','pipe','pipe'],windowsHide:true});
let output = '';
child.stdout.on('data',d=>output+=d);child.stderr.on('data',d=>output+=d);
await new Promise<void>((resolve,reject)=>{
  const timer=setTimeout(()=>{clearInterval(poll);reject(Error(output));},15000);
  const poll=setInterval(()=>{if(output.includes('http://localhost:')){clearTimeout(timer);clearInterval(poll);resolve();}},50);
  child.once('exit',code=>{clearTimeout(timer);clearInterval(poll);reject(Error(`Exit ${code}: ${output}`));});
});
after(async()=>{
  child.kill();await new Promise(resolve=>child.exitCode!==null?resolve(null):child.once('exit',resolve));
});
const base=`http://127.0.0.1:${port}/api`;
async function intake(body:unknown,headers:Record<string,string>={authorization:`Bearer ${secret}`}) {
  const r=await fetch(base+'/website/leads',{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(body)});
  return {status:r.status,data:await r.json()};
}
async function login(role:string) {
  const r=await fetch(base+'/login',{method:'POST',headers:{'content-type':'application/json','x-crm-request':'1'},body:JSON.stringify({email:`${role}@vellinfotech.demo`,password:'VellDemo@2026'})});
  assert.equal(r.status,200);return r.headers.get('set-cookie')!.split(';')[0]!;
}
async function get(path:string,cookie:string) {const r=await fetch(base+path,{headers:{cookie}});return {status:r.status,data:await r.json()};}
const body={submission_id:'website-test-001',name:'Website Learner',email:'web-intake@example.com',phone:'+91 9876543210',course:'Python',mode:'Online',consent:true,page_url:'https://www.vellinfotech.com/courses?private=discard',message:'Please call about evening classes.',utm_source:'google',utm_campaign:'python-course'};

test('website enquiries enter the existing sales workflow safely',async t=>{
  const admin=await login('admin'),counsellor=await login('counsellor'),student=await login('student');
  let leadId=0,activityId=0;
  await t.test('requires integration authentication and rejects browser submissions',async()=>{
    assert.equal((await intake(body,{})).status,401);
    assert.equal((await intake(body,{authorization:'Bearer incorrect'})).status,401);
    assert.equal((await intake(body,{authorization:`Bearer ${secret}`,origin:'https://www.vellinfotech.com'})).status,403);
    assert.equal((await get('/workspace','')).status,401);
  });
  await t.test('rejects missing consent, malformed fields, unknown courses and foreign pages',async()=>{
    for(const patch of [{consent:false},{email:'invalid'},{phone:'123'},{name:''},{course:'Unknown course'},{mode:'Offline'},{page_url:'https://evil.example'},{submission_id:'bad'}]) {
      assert.equal((await intake({...body,...patch})).status,400,JSON.stringify(patch));
    }
    assert.equal((await intake(null)).status,400);
    assert.equal((await intake([])).status,400);
    assert.equal((await get('/workspace',admin)).data.leads.length,7);
  });
  await t.test('creates an assigned website lead, attribution note, call task and integration audit',async()=>{
    const r=await intake(body);assert.equal(r.status,201);leadId=r.data.lead_id;activityId=r.data.activity_id;
    const workspace=(await get('/workspace',admin)).data;
    const lead=workspace.leads.find((l:any)=>l.id===leadId);
    assert.equal(lead.source,'Website');assert.equal(lead.status,'Not contacted');assert.equal(lead.counsellor_id,2);
    assert.equal(lead.follow_up,new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'}));
    const record=(await get(`/crm/records/lead/${leadId}`,counsellor)).data;
    assert.equal(record.notes.length,1);assert.ok(record.notes[0].body.includes('UTM source: google'));
    assert.ok(record.notes[0].body.includes('Contact consent: granted'));assert.ok(!record.notes[0].body.includes('private=discard'));
    assert.equal(record.activities.length,1);assert.equal(record.activities[0].priority,'High');
    assert.ok(Date.parse(record.activities[0].due_at)>Date.now());
    assert.ok(record.timeline.some((e:any)=>e.actor_name==='Website integration'));
    assert.equal((await get(`/crm/records/lead/${leadId}`,student)).status,403);
  });
  await t.test('retries are idempotent and a conflicting retry is rejected',async()=>{
    const retry=await intake(body);assert.equal(retry.status,200);assert.equal(retry.data.replay,true);assert.equal(retry.data.activity_id,activityId);
    assert.equal((await intake({...body,message:'Changed payload'})).status,409);
    const record=(await get(`/crm/records/lead/${leadId}`,admin)).data;
    assert.equal(record.notes.length,1);assert.equal(record.activities.length,1);
  });
  await t.test('repeat interest retains the owner and adds follow-up without a second lead',async()=>{
    const r=await intake({...body,submission_id:'website-test-repeat',email:body.email.toUpperCase(),message:'Also interested in weekends.'});
    assert.equal(r.status,200);assert.equal(r.data.duplicate,true);assert.equal(r.data.lead_id,leadId);
    assert.equal((await get('/workspace',admin)).data.leads.length,8);
    const record=(await get(`/crm/records/lead/${leadId}`,admin)).data;assert.equal(record.notes.length,2);assert.equal(record.activities.length,2);
  });
  await t.test('round robin persists and counsellors only see their assigned enquiries',async()=>{
    const r=await intake({...body,submission_id:'website-test-002',email:'second-web@example.com',phone:'9876543211'});assert.equal(r.status,201);
    const workspace=(await get('/workspace',admin)).data;
    assert.equal(workspace.leads.find((l:any)=>l.id===r.data.lead_id).counsellor_id,4);
    assert.equal((await get(`/crm/records/lead/${r.data.lead_id}`,counsellor)).status,404);
  });
  await t.test('phone matches under another email require staff review',async()=>{
    assert.equal((await intake({...body,submission_id:'website-phone-conflict',email:'different@example.com',phone:'9876543210'})).status,409);
  });
  await t.test('converted customers keep conversion and receive contact follow-up',async()=>{
    const r=await intake({...body,submission_id:'website-converted-001',email:'student@vellinfotech.demo'});assert.equal(r.status,200);
    const lead=(await get(`/crm/records/lead/${r.data.lead_id}`,admin)).data;
    assert.equal(lead.record.status,'Converted');
    const contact=(await get(`/crm/records/contact/${lead.conversion.contact_id}`,admin)).data;
    assert.ok(contact.notes.some((n:any)=>n.body.includes('website-converted-001')));
    assert.ok(contact.activities.some((a:any)=>a.id===r.data.activity_id));
  });
});
