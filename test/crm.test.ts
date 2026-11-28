import { test, after } from 'node:test';
import { accessFor, actionAllowed } from '../src/middleware/access.js';
import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';

if (!process.env.CRM_TEST_SCHEMA || !process.env.TEST_DATABASE_URL) {
  throw new Error('Run backend tests with npm test to use an isolated PostgreSQL schema.');
}
process.env.NODE_ENV = 'test';
await import('../src/database/seeds/seed.js');
// Seed closes its PostgreSQL client; the API runs in a separate process.
const { spawn } = await import('node:child_process');
const port = 41000 + Math.floor(Math.random()*10000);
const child = spawn(process.execPath,['--import','tsx','src/server.ts'],{cwd:process.cwd(),env:{...process.env,PORT:String(port)},stdio:['ignore','pipe','pipe']});
let output='';
child.stdout.on('data',d=>{output+=String(d);});
child.stderr.on('data',d=>{output+=String(d);});
await new Promise<void>((resolve,reject)=>{
  const timer=setTimeout(()=>{clearInterval(poll);reject(new Error('Server did not start: '+output));},15000);
  const poll=setInterval(()=>{if(output.includes('http://localhost:')){clearTimeout(timer);clearInterval(poll);resolve();}},50);
  child.once('exit',code=>{clearTimeout(timer);clearInterval(poll);reject(new Error(`Server exited ${code}: ${output}`));});
});
after(async()=>{
  child.kill();
  await new Promise(resolve=>child.exitCode!==null?resolve(null):child.once('exit',resolve));
});
async function request(path:string,method='GET',body?:unknown,cookie='',headers:Record<string,string>={}) {
  const response=await fetch(`http://127.0.0.1:${port}/api${path}`,{method,headers:{'content-type':'application/json','x-crm-request':'1',cookie,...headers},...(body?{body:JSON.stringify(body)}:{})});
  return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0] || ''};
}
async function login(role:string) {
  const response=await request('/login','POST',{email:`${role}@vellinfotech.demo`,password:'VellDemo@2026'});
  assert.equal(response.status,200);assert.ok(response.cookie);return response.cookie;
}
test('CRM permissions and admissions/payment workflows',async t=>{
  let admin='',counsellor='',student='',leadId=0;
  await t.test('backend exposes API health and does not serve frontend files',async()=>{
    assert.equal((await request('/health')).data.status,'ok');
    const root=await fetch(`http://127.0.0.1:${port}/`);
    assert.equal((await root.json()).service,'Vell Infotech CRM API');
    const page=await fetch(`http://127.0.0.1:${port}/index.html`);
    assert.equal(page.status,404);
  });
  await t.test('requires sign-in and rejects foreign-origin mutation',async()=>{
    assert.equal((await request('/workspace')).status,401);
    assert.equal((await request('/login','POST',{email:'admin@vellinfotech.demo',password:'VellDemo@2026'},'',{origin:'https://evil.example'})).status,403);
    admin=await login('admin');counsellor=await login('counsellor');student=await login('student');
  });
  await t.test('scopes records by role and rejects privilege escalation',async()=>{
    const a=await request('/workspace','GET',undefined,admin), c=await request('/workspace','GET',undefined,counsellor),s=await request('/workspace','GET',undefined,student);
    assert.equal(a.data.leads.length,7);assert.equal(c.data.leads.length,5);assert.equal(s.data.leads.length,0);
    assert.equal(s.data.users.length,0);assert.equal(s.data.enrolments.length,1);assert.equal(s.data.enrolments[0].student_id,s.data.user.id);
    assert.ok(c.data.leads.every((l:any)=>l.counsellor_id===c.data.user.id));
    assert.equal((await request('/leads/4/notes','GET',undefined,counsellor)).status,404);
    assert.equal((await request('/leads/2/notes','GET',undefined,student)).status,403);
    assert.equal((await request('/payments','POST',{},counsellor)).status,400);
    assert.equal((await request('/users','POST',{},student)).status,403);
    assert.equal((await request('/users/4','PATCH',{active:false},counsellor)).status,403);
    assert.equal((await request('/enrolments/1','PATCH',{progress:99,placement:'Placed'},student)).status,403);
  });
  await t.test('creates a lead, rejects duplicates and invalid dates, records notes',async()=>{
    const body={name:'Test Learner',email:'test@example.com',phone:'9999999999',course_id:2,counsellor_id:4,source:'Website',mode:'Online',follow_up:'2026-10-20',mobile:'+91 9876543210',secondary_email:'other@example.com',rating:'Warm',employee_count:10,annual_revenue:15000.25,city:'Chennai',description:'Initial enquiry'};
    const r=await request('/leads','POST',body,counsellor);assert.equal(r.status,201);leadId=r.data.id;
    assert.equal((await request('/leads','POST',body,counsellor)).status,409);
    assert.equal((await request(`/leads/${leadId}`,'PATCH',{status:'Interested',follow_up:'2026-02-30'},counsellor)).status,400);
    assert.equal((await request(`/leads/${leadId}`,'PATCH',{status:'Interested',follow_up:'2026-10-21'},counsellor)).status,200);
    assert.equal((await request(`/leads/${leadId}/notes`,'POST',{body:'Discussed the Python course.'},counsellor)).status,201);
    const notes=await request(`/leads/${leadId}/notes`,'GET',undefined,counsellor);assert.equal(notes.data.length,1);
    const workspace=await request('/workspace','GET',undefined,counsellor);
    const savedLead=workspace.data.leads.find((l:any)=>l.id===leadId);
    assert.equal(savedLead.counsellor_id,2);
    for(const key of ['mobile','secondary_email','rating','employee_count','annual_revenue','city','description'] as const)assert.equal(savedLead[key],body[key],key);
  });
  await t.test('extended lead fields persist, validate, and preserve partial updates',async()=>{
    const details={mobile:'+91 98765 43210',secondary_email:' Alternate@Example.com ',rating:'Hot',employee_count:25,annual_revenue:123456.75,street:'10 Main Road',city:'Chennai',state:'Tamil Nadu',postal_code:'600001',country:'India',description:'Weekend training preferred.\nCall after 6 PM.'};
    assert.equal((await request(`/leads/${leadId}`,'PATCH',details,counsellor)).status,200);
    const stored=(await request(`/crm/records/lead/${leadId}`,'GET',undefined,counsellor)).data.record;
    for(const [key,value] of Object.entries(details))assert.equal(stored[key],key==='secondary_email'?'alternate@example.com':value,key);
    for(const invalid of [{secondary_email:'invalid'},{mobile:'not-a-phone'},{rating:'Invalid'},{employee_count:1.5},{employee_count:-1},{annual_revenue:'12.345'},{annual_revenue:-1},{description:'x'.repeat(2001)},{city:123}]) {
      assert.equal((await request(`/leads/${leadId}`,'PATCH',invalid,counsellor)).status,400,JSON.stringify(invalid).slice(0,80));
    }
    assert.equal((await request(`/leads/${leadId}`,'PATCH',{rating:'Warm'},counsellor)).status,200);
    const updated=(await request('/workspace','GET',undefined,counsellor)).data.leads.find((l:any)=>l.id===leadId);
    assert.equal(updated.rating,'Warm');assert.equal(updated.city,'Chennai');assert.equal(updated.annual_revenue,123456.75);
    assert.equal((await request(`/leads/${leadId}`,'PATCH',{employee_count:0,annual_revenue:0},counsellor)).status,200);
    const zero=(await request(`/crm/records/lead/${leadId}`,'GET',undefined,counsellor)).data.record;
    assert.equal(zero.employee_count,0);assert.equal(zero.annual_revenue,0);
    assert.equal((await request(`/leads/${leadId}`,'PATCH',{employee_count:'',annual_revenue:null,secondary_email:''},counsellor)).status,200);
    const cleared=(await request(`/crm/records/lead/${leadId}`,'GET',undefined,counsellor)).data.record;
    assert.equal(cleared.employee_count,null);assert.equal(cleared.annual_revenue,null);assert.equal(cleared.secondary_email,'');assert.equal(cleared.city,'Chennai');
    assert.equal((await request(`/leads/${leadId}`,'PATCH',details,student)).status,403);
  });
  await t.test('specific enquiry sources persist on create and edit; legacy social sources remain available',async()=>{
    const workspace=await request('/workspace','GET',undefined,counsellor);
    const platforms=['Instagram','Facebook','Google Ads','Walk-in','Referral','Website'];
    assert.deepEqual(workspace.data.leadSources,platforms);
    const all=await request('/workspace','GET',undefined,admin);
    assert.ok(all.data.leads.some((lead:any)=>lead.source==='Social media'));
    const legacy=all.data.leads.find((lead:any)=>lead.source==='Social media');
    assert.equal((await request(`/leads/${legacy.id}`,'PATCH',{source:'Social media',designation:'Student'},admin)).status,200);
    const created=await request('/leads','POST',{name:'Social Enquiry',email:'social-source@example.com',phone:'9999999998',course_id:2,source:'Instagram',mode:'Online'},counsellor);
    assert.equal(created.status,201);
    for(const source of platforms) {
      assert.equal((await request(`/leads/${created.data.id}`,'PATCH',{source},counsellor)).status,200,source);
      const saved=await request('/workspace','GET',undefined,counsellor);
      assert.equal(saved.data.leads.find((lead:any)=>lead.id===created.data.id).source,source);
    }
    assert.equal((await request(`/leads/${created.data.id}`,'PATCH',{source:'Unsupported platform'},counsellor)).status,400);
    for(const source of ['WhatsApp','Social media','Google Search']) assert.equal((await request(`/leads/${created.data.id}`,'PATCH',{source},counsellor)).status,400);
    assert.equal((await request('/leads','POST',{name:'Invalid Source',email:'invalid-source@example.com',phone:'9999999998',course_id:2,source:'Unsupported platform',mode:'Online'},counsellor)).status,400);
  });
  await t.test('lead statuses persist, support bulk updates, and protect real conversion',async()=>{
    const expected=['Not contacted','RNR/Not Reachable','In progress','Call me later','Bad timing','Junk lead','Network coverage','Converted','Not interested','Interested','Language barrier'];
    const workspace=await request('/workspace','GET',undefined,counsellor);
    assert.deepEqual(workspace.data.leadStatuses,expected);
    assert.equal(workspace.data.leads.find((lead:any)=>lead.id===7).status,'Not contacted');
    for(const status of expected.filter(s=>s!=='Converted')) {
      assert.equal((await request(`/leads/${leadId}`,'PATCH',{status},counsellor)).status,200,status);
      const saved=await request('/workspace','GET',undefined,counsellor);
      assert.equal(saved.data.leads.find((lead:any)=>lead.id===leadId).status,status);
      if(['Junk lead','Not interested'].includes(status)) assert.equal((await request(`/crm/leads/${leadId}/convert`,'POST',{create_deal:false},counsellor)).status,409);
    }
    assert.equal((await request(`/leads/${leadId}`,'PATCH',{status:'Converted'},counsellor)).status,400);
    assert.equal((await request(`/leads/${leadId}`,'PATCH',{status:'New'},counsellor)).status,400);
    assert.equal((await request('/crm/leads/bulk','POST',{ids:[leadId],action:'stage',status:'RNR/Not Reachable'},counsellor)).status,200);
    assert.equal((await request('/crm/leads/bulk','POST',{ids:[leadId],action:'stage',status:'Converted'},counsellor)).status,400);
    assert.equal((await request(`/leads/${leadId}`,'PATCH',{status:'Interested'},counsellor)).status,200);
  });
  await t.test('enrolment creates an isolated student account atomically',async()=>{
    const body={course_id:1,batch:'Python Weekend 10:00 IST',start_date:'2026-10-25',total_fee:25000,password:'TestStudent@2026'};
    assert.equal((await request(`/leads/${leadId}/enrol`,'POST',body,counsellor)).status,409);
    const converted=await request(`/crm/leads/${leadId}/convert`,'POST',{create_deal:true,deal:{name:'Test student · Python',amount:25000,closing_date:'2026-10-25',stage:'Qualification'}},counsellor);
    assert.equal(converted.status,201);
    const path=`/crm/deals/${converted.data.deal_id}/enrol`;
    assert.equal((await request(path,'POST',body,counsellor)).status,409);
    assert.equal((await request(`/crm/deals/${converted.data.deal_id}/stage`,'PATCH',{stage:'Closed won'},counsellor)).status,200);
    assert.equal((await request(path,'POST',{...body,initial_payment_amount:25001,initial_payment_method:'UPI',initial_payment_reference:'INVALID'},counsellor)).status,400);
    assert.equal((await request(path,'POST',{...body,initial_payment_amount:5000,initial_payment_method:'UPI'},counsellor)).status,400);
    assert.equal((await request(path,'POST',body,counsellor)).status,201);
    assert.equal((await request(path,'POST',body,counsellor)).status,409);
    const r=await request('/login','POST',{email:'test@example.com',password:body.password});assert.equal(r.status,200);
    const s=await request('/workspace','GET',undefined,r.cookie);assert.equal(s.data.enrolments.length,1);assert.equal(s.data.enrolments[0].email,'test@example.com');assert.equal(s.data.payments.length,0);
    assert.equal((await request(`/leads/${leadId}`,'PATCH',{status:'New'},counsellor)).status,409);
  });
  await t.test('payment validation prevents overpayment and duplicate references',async()=>{
    const body={enrolment_id:1,amount:10000,method:'UPI',reference:'TEST-001'};
    assert.equal((await request('/payments','POST',{...body,amount:31000},admin)).status,400);
    assert.equal((await request('/payments','POST',body,admin)).status,201);
    assert.equal((await request('/payments','POST',body,admin)).status,409);
    assert.equal((await request('/payments','POST',{...body,amount:-5,reference:'TEST-002'},admin)).status,400);
    const s=await request('/workspace','GET',undefined,student);assert.equal(s.data.enrolments[0].paid,25000);assert.equal(s.data.payments.length,2);
    const [latest,original] = s.data.payments;
    assert.equal(latest.paid_to_date,25000);
    assert.equal(original.paid_to_date,15000,'later payments do not change an older receipt cumulative amount');
    assert.equal(latest.total_fee,s.data.enrolments[0].total_fee);
    assert.equal(latest.student_id,s.data.user.id);
    assert.ok(latest.recorded_by_name);
  });
  await t.test('counsellor payments enforce ownership and serialize competing payments',async()=>{
    const workspace=(await request('/workspace','GET',undefined,counsellor)).data;
    assert.ok(workspace.access.modules.includes('catalogue'));
    assert.ok(workspace.courses.every((c:any)=>Number.isInteger(c.fee)));
    const own=workspace.enrolments.find((e:any)=>e.email==='test@example.com');
    assert.ok(own);
    const all=(await request('/workspace','GET',undefined,admin)).data;
    const other=all.enrolments.find((e:any)=>e.counsellor_id!==workspace.user.id);
    assert.ok(other);
    const body={enrolment_id:own.id,amount:15000,method:'UPI',reference:'COUNSELLOR-A'};
    assert.equal((await request('/payments','POST',{...body,enrolment_id:other.id},counsellor)).status,404);
    assert.equal((await request('/payments','POST',body,student)).status,403);
    const results=await Promise.all([request('/payments','POST',body,counsellor),request('/payments','POST',{...body,reference:'COUNSELLOR-B'},counsellor)]);
    assert.deepEqual(results.map(r=>r.status).sort(),[201,400]);
    const winner=results[0].status===201?'COUNSELLOR-A':'COUNSELLOR-B';
    assert.equal((await request('/payments','POST',{...body,amount:1,reference:winner},counsellor)).status,409);
    const updated=(await request('/workspace','GET',undefined,counsellor)).data;
    assert.equal(updated.enrolments.find((e:any)=>e.id===own.id).paid,15000);
    assert.ok(updated.payments.every((p:any)=>updated.enrolments.some((e:any)=>e.id===p.enrolment_id)));
  });
  await t.test('blocks administrator course updates; guards self-deactivation and assigned leads',async()=>{
    assert.equal((await request('/enrolments/1','PATCH',{progress:101,placement:'Training'},admin)).status,403);
    assert.equal((await request('/enrolments/1','PATCH',{progress:80,placement:'Interview ready'},admin)).status,403);
    const s=await request('/workspace','GET',undefined,student);assert.equal(s.data.enrolments[0].progress,35);assert.equal(s.data.enrolments[0].course_status,'In progress');
    assert.equal((await request('/users/1','PATCH',{active:false},admin)).status,400);
    assert.equal((await request('/users/4','PATCH',{active:false},admin)).status,409);
    const a=await request('/workspace','GET',undefined,admin);assert.ok(a.data.audit.length>=6);
  });
  await t.test('only admins manage courses; changing catalogue fees preserves agreed fees',async()=>{
    const body={name:'Generative AI',category:'Data & AI',duration:'12 weeks',fee:42000};
    assert.equal((await request('/courses','POST',body,counsellor)).status,403);
    assert.equal((await request('/courses','POST',body,student)).status,403);
    assert.equal((await request('/courses','POST',{...body,fee:0},admin)).status,400);
    assert.equal((await request('/courses','POST',body,admin)).status,201);
    assert.equal((await request('/courses/1','PATCH',{...body,name:'Full Stack Development',fee:50000},admin)).status,200);
    const workspace=await request('/workspace','GET',undefined,student);
    assert.equal(workspace.data.courses.find((c:any)=>c.id===1).fee,50000);
    assert.equal(workspace.data.enrolments[0].total_fee,45000);
  });
  await t.test('audit history enforces permissions, records changes, and excludes secrets',async()=>{
    assert.equal((await request('/audit')).status,401);
    assert.equal((await request('/audit','GET',undefined,counsellor)).status,403);
    assert.equal((await request('/audit?export=1','GET',undefined,student)).status,403);
    assert.equal((await request('/audit/1','DELETE',undefined,admin)).status,404);
    const course=await request('/audit?entity=course&q=updated','GET',undefined,admin);
    assert.equal(course.status,200);
    const event=course.data.rows[0];
    assert.equal(event.actor_name,'Priya Raman');assert.equal(event.actor_role,'admin');
    assert.ok(event.details.changes.some((c:any)=>c.field==='fee' && c.before===45000 && c.after===50000));
    // Only the successful payment is logged; failed/rolled-back writes add no success event.
    const payments=await request('/audit?entity=payment','GET',undefined,admin);
    assert.equal(payments.data.total,1);
    assert.ok(payments.data.rows[0].details.changes.some((c:any)=>c.field==='amount' && c.after===10000));
    const failed=await request('/login','POST',{email:'unregistered@example.com',password:'DoNotLogThisPassword'});
    assert.equal(failed.status,401);
    const security=await request('/audit?entity=session&outcome=failure','GET',undefined,admin);
    assert.equal(security.data.total,1);assert.equal(security.data.rows[0].actor_id,null);
    assert.equal(security.data.rows[0].actor_name,'Unauthenticated visitor');
    for(let i=0;i<28;i++) assert.equal((await request('/leads/2/notes','POST',{body:'Private note: never copy to audit'},admin)).status,201);
    const first=await request('/audit?entity=lead&q=Counselling%20note','GET',undefined,admin);
    const second=await request('/audit?entity=lead&q=Counselling%20note&page=2','GET',undefined,admin);
    assert.equal(first.data.rows.length,25);assert.ok(second.data.rows.length>0);
    assert.ok(first.data.rows.every((a:any)=>!second.data.rows.some((b:any)=>a.id===b.id)));
    const all=await request('/audit?export=1','GET',undefined,admin);
    const text=JSON.stringify(all.data);
    for(const secret of ['DoNotLogThisPassword','unregistered@example.com','VellDemo@2026','TestStudent@2026','Private note: never copy to audit','crm_session']) assert.ok(!text.includes(secret));
    assert.ok(all.data.total>25);
    assert.equal((await request('/audit?entity=audit','GET',undefined,admin)).data.rows[0].action,'Activity log exported');
    assert.equal((await request('/audit?q=%25','GET',undefined,admin)).data.total,0);
    for(const query of ['page=0','actor=-1','entity=invalid','from=2026-02-30','from=2026-10-22&to=2026-10-21','q[]=bad']) {
      assert.equal((await request('/audit?'+query,'GET',undefined,admin)).status,400,query);
    }
  });
  await t.test('audit dates include entire IST days and persisted events reject edits',async()=>{
    const connection=new PrismaClient();
    try {
      for(const instant of ['2026-10-20 18:29:59','2026-10-20 18:30:00','2026-10-21 18:29:59','2026-10-21 18:30:00']) {
        await connection.$executeRawUnsafe("INSERT INTO audit (actor_id,action,entity,entity_id,actor_name,actor_role,created_at) VALUES (1,'IST boundary fixture','audit',0,'Priya Raman','admin',$1)",instant);
      }
      const day=await request('/audit?q=IST%20boundary%20fixture&from=2026-10-21&to=2026-10-21','GET',undefined,admin);
      assert.equal(day.data.total,2);
      assert.deepEqual(day.data.rows.map((r:any)=>r.created_at),['2026-10-21 18:29:59','2026-10-20 18:30:00']);
      await assert.rejects(connection.$executeRawUnsafe('UPDATE audit SET action=$1 WHERE id=$2','tamper',day.data.rows[0].id));
      await assert.rejects(connection.$executeRawUnsafe('DELETE FROM audit WHERE id=$1',day.data.rows[0].id));
    } finally {await connection.$disconnect();}
  });
  await t.test('profiles persist per account, validate input, and preserve managed credentials',async()=>{
    assert.equal((await request('/profile')).status,401);
    assert.equal((await request('/profile','PATCH',{name:'Anonymous'})).status,401);
    const initial=await request('/profile','GET',undefined,student);
    assert.equal(initial.data.id,3);assert.equal(initial.data.role,'student');
    assert.equal(initial.data.phone,'9000000001');
    assert.ok(initial.data.active_sessions>=1);assert.ok(initial.data.last_sign_in);
    assert.ok(!('password' in initial.data));
    const body={name:'Arun Updated',headline:'Aspiring full stack developer',phone:'+91 98765 43210',city:'Chennai',country:'India',current_address:'12 Example Street\nChennai 600032',permanent_address:'45 Home Street\nMadurai 625001',organization:'Test College',qualification:'B.Sc. Computer Science',skills:'JavaScript, React',bio:'Private profile biography <script>alert(1)</script>',linkedin_url:'https://www.linkedin.com/in/arun-test'};
    const saved=await request('/profile','PATCH',body,student);
    assert.equal(saved.status,200);assert.equal(saved.data.name,body.name);assert.equal(saved.data.city,body.city);assert.equal(saved.data.current_address,body.current_address);assert.equal(saved.data.permanent_address,body.permanent_address);assert.ok(saved.data.updated_at);
    const workspace=await request('/workspace','GET',undefined,student);
    assert.equal(workspace.data.user.name,body.name);assert.equal(workspace.data.profile.bio,body.bio);
    const another=await login('student');
    assert.equal((await request('/profile','GET',undefined,another)).data.phone,body.phone);
    assert.equal((await request('/profile','GET',undefined,admin)).data.name,'Priya Raman');
    assert.equal((await request('/profile/1','PATCH',body,student)).status,404);
    for(const extra of [{id:1},{user_id:1},{role:'admin'},{email:'new@example.com'},{active:0},{password:'SneakySecret@2026'},{updated_at:'2026-01-01'},JSON.parse('{"__proto__":"bad"}')]) {
      assert.equal((await request('/profile','PATCH',{name:'Must not save',...extra},student)).status,400);
    }
    for(const invalid of [{name:''},{phone:'not a number'},{phone:'1234567890123456'},{bio:'x'.repeat(1001)},{skills:[]},{linkedin_url:'javascript:alert(1)'},{linkedin_url:'http://linkedin.com/in/test'},{linkedin_url:'https://linkedin.com.evil.example/in/test'},{linkedin_url:'https://evil.example'},{linkedin_url:'https://user:pass@linkedin.com/in/test'}]) {
      assert.equal((await request('/profile','PATCH',invalid,student)).status,400);
    }
    assert.equal((await request('/profile','GET',undefined,student)).data.name,body.name);
    assert.equal((await request('/profile','PATCH',{headline:'Updated headline'},student)).status,200);
    const partial=await request('/profile','GET',undefined,student);assert.equal(partial.data.phone,body.phone);assert.equal(partial.data.bio,body.bio);assert.equal(partial.data.current_address,body.current_address);assert.equal(partial.data.permanent_address,body.permanent_address);
    for (const field of ['current_address','permanent_address']) {
      assert.equal((await request('/profile','PATCH',{[field]:'x'.repeat(501)},student)).status,400);
      assert.equal((await request('/profile','PATCH',{[field]:123},student)).status,400);
    }
    assert.equal((await request('/profile','GET',undefined,admin)).data.current_address,'');
    assert.equal((await request('/profile','GET',undefined,another)).data.permanent_address,body.permanent_address);
    const events=await request('/audit?entity=user&q=Profile%20updated','GET',undefined,admin);
    assert.ok(events.data.rows.some((row:any)=>row.entity_id===3 && row.details.changes.some((c:any)=>c.field==='name' && c.before==='Arun Kumar' && c.after===body.name)));
    assert.ok(!JSON.stringify(events.data).includes(body.bio));assert.ok(!JSON.stringify(events.data).includes(body.phone));assert.ok(!JSON.stringify(events.data).includes(body.current_address));assert.ok(!JSON.stringify(events.data).includes(body.permanent_address));
    const cleared={...Object.fromEntries(Object.keys(body).map(key=>[key,''])),name:'Arun Kumar'};
    const reset=await request('/profile','PATCH',cleared,student);assert.equal(reset.status,200);assert.equal(reset.data.phone,'');assert.equal(reset.data.skills,'');assert.equal(reset.data.current_address,'');assert.equal(reset.data.permanent_address,'');
    for(const cookie of [admin,counsellor]){
      assert.equal((await request('/profile','PATCH',{organization:'Vell Infotech'},cookie)).status,200);
      assert.equal((await request('/profile','GET',undefined,cookie)).data.organization,'Vell Infotech');
    }
  });
  await t.test('sales CRM converts leads into linked records, retains history, and enforces record access',async()=>{
    assert.equal((await request('/crm/workspace')).status,401);
    assert.equal((await request('/crm/workspace','GET',undefined,student)).status,403);
    const otherLogin=await request('/login','POST',{email:'karthik@vellinfotech.demo',password:'VellDemo@2026'});assert.equal(otherLogin.status,200);
    const other=otherLogin.cookie;
    const body={name:'Sales Prospect',email:'sales-prospect@example.com',phone:'9876543210',course_id:2,counsellor_id:2,source:'Website',mode:'Online',company:'Example Labs',designation:'Engineer',industry:'Software',website:'https://example.com',current_address:'Sales prospect current address',permanent_address:'Sales prospect permanent address'};
    const created=await request('/leads','POST',body,counsellor);assert.equal(created.status,201);const lead=created.data.id;
    assert.equal((await request(`/leads/${lead}`,'PATCH',{designation:'Lead Engineer',follow_up:'2026-11-01'},counsellor)).status,200);
    assert.equal((await request(`/leads/${lead}`,'PATCH',{industry:'Information technology'},counsellor)).status,200);
    const edited=await request(`/crm/records/lead/${lead}`,'GET',undefined,counsellor);assert.equal(edited.data.record.designation,'Lead Engineer');assert.equal(edited.data.record.follow_up,'2026-11-01');
    const account=await request('/crm/accounts','POST',{name:body.company,website:body.website,phone:body.phone,industry:body.industry,owner_id:2},admin);assert.equal(account.status,201);
    const contact=await request('/crm/contacts','POST',{name:'Existing Contact',email:body.email,phone:'9000000099',designation:'Manager',owner_id:2,account_id:account.data.id,permanent_address:'Existing verified permanent address'},admin);assert.equal(contact.status,201);
    assert.equal((await request(`/leads/${lead}/notes`,'POST',{body:'Original counselling history'},counsellor)).status,201);
    assert.equal((await request(`/crm/records/lead/${lead}/notes`,'POST',{body:'CRM note before conversion'},counsellor)).status,201);
    const task=await request('/crm/activities','POST',{type:'task',subject:'Discuss proposal',entity:'lead',entity_id:lead,due_at:'2026-10-22T10:00',priority:'High'},counsellor);assert.equal(task.status,201);
    assert.equal((await request(`/crm/activities/${task.data.id}`,'PATCH',{priority:'Low',description:'Private activity description'},counsellor)).status,200);
    assert.equal((await request(`/crm/activities/${task.data.id}`,'PATCH',{due_at:'2026-02-30T10:00'},counsellor)).status,400);
    const activityAudit=await request('/audit?entity=activity','GET',undefined,admin);
    assert.ok(activityAudit.data.rows.some((r:any)=>r.details.changes?.some((c:any)=>c.field==='priority'&&c.before==='High'&&c.after==='Low')));
    assert.ok(!JSON.stringify(activityAudit.data).includes('Private activity description'));
    const preview=await request(`/crm/leads/${lead}/conversion`,'GET',undefined,counsellor);
    assert.equal(preview.data.contact.id,contact.data.id);assert.equal(preview.data.account.id,account.data.id);
    assert.equal((await request(`/crm/leads/${lead}/conversion`,'GET',undefined,other)).status,404);
    const conversion={create_deal:true,deal:{name:'Sales Prospect · Python',amount:25000,closing_date:'2026-11-01',stage:'Qualification'}};
    assert.equal((await request(`/crm/leads/${lead}/convert`,'POST',{...conversion,deal:{...conversion.deal,closing_date:'2026-02-30'}},counsellor)).status,400);
    const result=await request(`/crm/leads/${lead}/convert`,'POST',conversion,counsellor);assert.equal(result.status,201);
    const convertedWorkspace=await request('/workspace','GET',undefined,counsellor);
    assert.equal(convertedWorkspace.data.leads.find((row:any)=>row.id===lead).status,'Converted');
    assert.equal(result.data.contact_id,contact.data.id);assert.equal(result.data.account_id,account.data.id);assert.equal(result.data.reused_contact,true);assert.equal(result.data.reused_account,true);assert.ok(result.data.deal_id);
    assert.equal((await request(`/crm/leads/${lead}/convert`,'POST',conversion,counsellor)).status,409);
    assert.equal((await request(`/leads/${lead}`,'PATCH',{status:'New'},counsellor)).status,409);
    assert.equal((await request(`/leads/${lead}/enrol`,'POST',{},counsellor)).status,409);
    const details=await request(`/crm/records/contact/${contact.data.id}`,'GET',undefined,counsellor);
    assert.equal(details.data.record.name,'Existing Contact');assert.equal(details.data.record.phone,'9000000099');assert.equal(details.data.record.current_address,body.current_address);assert.equal(details.data.record.permanent_address,'Existing verified permanent address');
    assert.ok(details.data.notes.some((n:any)=>n.body==='Original counselling history'));assert.ok(details.data.notes.some((n:any)=>n.body==='CRM note before conversion'));
    assert.equal(details.data.activities[0].entity,'contact');assert.equal(details.data.activities[0].due_at,'2026-10-22T04:30:00.000Z');
    assert.ok(details.data.timeline.some((e:any)=>e.action==='Lead converted'));
    assert.equal(details.data.related.deals[0].id,result.data.deal_id);
    assert.equal((await request(`/crm/records/contact/${contact.data.id}`,'GET',undefined,other)).status,404);
    assert.equal((await request(`/crm/deals/${result.data.deal_id}/stage`,'PATCH',{stage:'Closed won'},other)).status,404);
    assert.equal((await request(`/crm/deals/${result.data.deal_id}/stage`,'PATCH',{stage:'Closed won'},counsellor)).status,200);
    assert.equal((await request(`/crm/activities/${task.data.id}`,'PATCH',{status:'Completed'},counsellor)).status,200);
    const won=await request('/crm/workspace','GET',undefined,counsellor);assert.equal(won.data.deals.find((d:any)=>d.id===result.data.deal_id).stage,'Closed won');assert.equal(won.data.activities.find((a:any)=>a.id===task.data.id).status,'Completed');
    const enrolBody={course_id:2,batch:'Sales admission / Weekend',start_date:'2026-11-05',total_fee:25000,password:'SalesStudent@2026',initial_payment_amount:5000,initial_payment_method:'UPI',initial_payment_reference:'DEAL-INITIAL-001'};
    assert.equal((await request(`/crm/deals/${result.data.deal_id}/enrol`,'POST',enrolBody,other)).status,404);
    assert.equal((await request(`/crm/deals/${result.data.deal_id}/enrol`,'POST',{...enrolBody,password:'short'},counsellor)).status,400);
    // A duplicate reference must roll back the student and enrolment so a retry can succeed.
    assert.equal((await request(`/crm/deals/${result.data.deal_id}/enrol`,'POST',{...enrolBody,initial_payment_reference:'TEST-001'},counsellor)).status,409);
    assert.equal((await request(`/crm/deals/${result.data.deal_id}/enrol`,'POST',enrolBody,counsellor)).status,201);
    assert.equal((await request(`/crm/deals/${result.data.deal_id}/enrol`,'POST',enrolBody,counsellor)).status,409);
    const enrolled=await request('/login','POST',{email:body.email,password:enrolBody.password});assert.equal(enrolled.status,200);
    const portal=await request('/workspace','GET',undefined,enrolled.cookie);assert.equal(portal.data.enrolments.length,1);assert.equal(portal.data.enrolments[0].course,'Python');assert.deepEqual(portal.data.crm,{});assert.equal(portal.data.enrolments[0].paid,5000);assert.equal(portal.data.payments[0].reference,'DEAL-INITIAL-001');
    assert.ok((await request(`/crm/records/deal/${result.data.deal_id}`,'GET',undefined,counsellor)).data.enrolment);
    const repeatDeal=await request('/crm/deals','POST',{name:'Second course opportunity',contact_id:contact.data.id,owner_id:2,amount:20000,closing_date:'2026-12-01',stage:'Closed won'},counsellor);assert.equal(repeatDeal.status,201);
    assert.equal((await request(`/crm/deals/${repeatDeal.data.id}/enrolment`,'GET',undefined,counsellor)).data.existing_student,true);
    assert.equal((await request(`/crm/deals/${repeatDeal.data.id}/enrol`,'POST',{...enrolBody,password:undefined,initial_payment_amount:0},counsellor)).status,201);
    assert.equal((await request('/login','POST',{email:body.email,password:enrolBody.password})).status,200);
    const scoped=await request('/crm/workspace','GET',undefined,other);assert.ok(!scoped.data.contacts.some((c:any)=>c.id===contact.data.id));assert.ok(!scoped.data.deals.some((d:any)=>d.id===result.data.deal_id));
    const lead2=await request('/leads','POST',{...body,email:'contact-only@example.com',company:''},counsellor);
    const contactOnly=await request(`/crm/leads/${lead2.data.id}/convert`,'POST',{create_deal:false},counsellor);assert.equal(contactOnly.status,201);assert.equal(contactOnly.data.deal_id,null);assert.equal(contactOnly.data.account_id,null);
    const userCheck=await request('/workspace','GET',undefined,admin);assert.ok(!userCheck.data.users.some((u:any)=>u.email==='contact-only@example.com'));
    const rollback=await request('/leads','POST',{...body,email:'rollback@example.com',company:'Rollback Company'},counsellor);
    const existing=await request('/crm/contacts','POST',{name:'Rollback contact',email:'rollback@example.com',owner_id:2,account_id:account.data.id},admin);assert.equal(existing.status,201);
    const before=await request('/crm/workspace','GET',undefined,admin);
    assert.equal((await request(`/crm/leads/${rollback.data.id}/convert`,'POST',{create_deal:false},counsellor)).status,409);
    const after=await request('/crm/workspace','GET',undefined,admin);assert.equal(after.data.accounts.length,before.data.accounts.length);assert.ok(!after.data.accounts.some((a:any)=>a.name==='Rollback Company'));
    assert.equal((await request(`/crm/records/lead/${rollback.data.id}`,'GET',undefined,counsellor)).data.conversion,null);
    assert.equal((await request('/crm/leads/bulk','POST',{ids:[rollback.data.id],action:'owner',owner_id:4},counsellor)).status,403);
    assert.equal((await request('/crm/leads/bulk','POST',{ids:[rollback.data.id,4],action:'stage',status:'Lost'},counsellor)).status,404);
    assert.equal((await request('/crm/leads/bulk','POST',{ids:[lead],action:'stage',status:'Lost'},admin)).status,409);
    assert.equal((await request('/crm/leads/bulk','POST',{ids:[rollback.data.id],action:'stage',status:'Interested'},counsellor)).status,200);
    assert.equal((await request('/crm/activities','POST',{type:'meeting',subject:'Bad date',entity:'contact',entity_id:contact.data.id,due_at:'2026-02-30T10:00'},counsellor)).status,400);
    assert.equal((await request('/crm/accounts','POST',{name:'Unsafe URL',website:'javascript:alert(1)'},admin)).status,400);
    assert.equal((await request('/crm/exports','POST',{module:'deals'},counsellor)).status,403);
    assert.equal((await request('/crm/exports','POST',{module:'deals'},admin)).status,200);
    assert.ok((await request('/audit?entity=audit&q=Deals%20exported','GET',undefined,admin)).data.total>=1);
    const transfer=await request('/crm/contacts/'+contact.data.id,'PATCH',{name:'Existing Contact',email:body.email,phone:'9000000099',designation:'Manager',account_id:account.data.id,owner_id:4},admin);assert.equal(transfer.status,200);
    assert.equal((await request(`/crm/records/contact/${contact.data.id}`,'GET',undefined,counsellor)).status,404);
    assert.equal((await request(`/crm/records/deal/${result.data.deal_id}`,'GET',undefined,counsellor)).status,404);
    assert.equal((await request(`/crm/records/deal/${result.data.deal_id}`,'GET',undefined,other)).status,200);
    assert.equal((await request(`/crm/records/lead/${lead}`,'GET',undefined,other)).status,200);
  });
  await t.test('lead addresses persist, validate, convert to contacts and stay out of audit exports',async()=>{
    const body={name:'Address Prospect',email:'address-prospect@example.com',phone:'9876543299',course_id:2,source:'Website',mode:'Online',current_address:'10 Current Street\nChennai 600032',permanent_address:'20 Permanent Street\nMadurai 625001'};
    const created=await request('/leads','POST',body,counsellor);assert.equal(created.status,201);
    const id=created.data.id;
    const details=await request(`/crm/records/lead/${id}`,'GET',undefined,counsellor);
    assert.equal(details.data.record.current_address,body.current_address);assert.equal(details.data.record.permanent_address,body.permanent_address);
    assert.equal((await request(`/leads/${id}`,'PATCH',{designation:'Developer'},counsellor)).status,200);
    for(const field of ['current_address','permanent_address']) {
      assert.equal((await request(`/leads/${id}`,'PATCH',{[field]:'x'.repeat(501)},counsellor)).status,400);
      assert.equal((await request(`/leads/${id}`,'PATCH',{[field]:123},counsellor)).status,400);
    }
    const converted=await request(`/crm/leads/${id}/convert`,'POST',{create_deal:false},counsellor);assert.equal(converted.status,201);
    const contactId=converted.data.contact_id;
    const contact=(await request(`/crm/records/contact/${contactId}`,'GET',undefined,counsellor)).data.record;
    assert.equal(contact.current_address,body.current_address);assert.equal(contact.permanent_address,body.permanent_address);
    assert.equal((await request(`/leads/${id}`,'PATCH',{current_address:'Changed'},counsellor)).status,409);
    assert.equal((await request(`/crm/contacts/${contactId}`,'PATCH',{...contact,current_address:'New current address'},counsellor)).status,200);
    const updated=(await request(`/crm/records/contact/${contactId}`,'GET',undefined,counsellor)).data.record;
    assert.equal(updated.current_address,'New current address');assert.equal(updated.permanent_address,body.permanent_address);
    assert.equal((await request(`/crm/contacts/${contactId}`,'PATCH',{...contact,current_address:'x'.repeat(501)},counsellor)).status,400);
    assert.equal((await request(`/crm/records/lead/${id}`,'GET',undefined,student)).status,403);
    const events=await request('/audit?entity=lead','GET',undefined,admin);
    assert.ok(!JSON.stringify(events.data).includes(body.current_address));assert.ok(!JSON.stringify(events.data).includes(body.permanent_address));
    const contactEvents=await request('/audit?entity=contact','GET',undefined,admin);
    assert.ok(!JSON.stringify(contactEvents.data).includes('New current address'));
  });
  await t.test('staff access profiles enforce modules and filter workspace data',async()=>{
    const cookies:Record<string,string>={};
    for(const profile of ['sales_manager','marketing','finance','placement']) {
      const account={name:`Test ${profile}`,email:`${profile}@team.example`,password:'TeamTesting@2026',access_profile:profile};
      assert.equal((await request('/users','POST',account,counsellor)).status,403);
      assert.equal((await request('/users','POST',account,admin)).status,201);
      const signed=await request('/login','POST',{email:account.email,password:account.password});assert.equal(signed.status,200);cookies[profile]=signed.cookie;
      const workspace=(await request('/workspace','GET',undefined,signed.cookie)).data;
      assert.ok(workspace.access.modules.length);assert.equal(workspace.users.length,0);assert.equal(workspace.audit.length,0);
      for(const endpoint of ['/users','/users/1/password'])assert.equal((await request(endpoint,'POST',{},signed.cookie)).status,403);
      assert.equal((await request('/audit','GET',undefined,signed.cookie)).status,403);
      assert.equal((await request('/courses','POST',{},signed.cookie)).status,403);
    }
    const accessEvents=(await request('/audit?entity=session','GET',undefined,admin)).data.rows;
    assert.ok(accessEvents.some((event:any)=>event.actor_role==='finance'));
    assert.ok(accessEvents.some((event:any)=>event.actor_role==='sales_manager'));
    const manager=(await request('/workspace','GET',undefined,cookies.sales_manager)).data;
    assert.ok(manager.leads.some((lead:any)=>lead.counsellor_id===4));assert.ok(manager.crm.contacts.length);
    assert.equal(manager.payments.length,0);assert.ok(manager.enrolments.every((row:any)=>!('total_fee' in row)&&!('paid' in row)));
    const finance=(await request('/workspace','GET',undefined,cookies.finance)).data;
    assert.equal(finance.leads.length,0);assert.equal(finance.crm.contacts.length,0);assert.equal(finance.crm.deals.length,0);
    assert.ok(finance.payments.length);assert.ok(finance.enrolments.every((row:any)=>'total_fee' in row));
    assert.equal((await request('/leads','POST',{},cookies.finance)).status,403);
    assert.equal((await request('/payments','POST',{},cookies.finance)).status,400);
    assert.equal((await request('/enrolments/1','PATCH',{progress:20},cookies.finance)).status,403);
    assert.equal((await request('/crm/deals/1/enrolment','GET',undefined,cookies.finance)).status,403);
    const placement=(await request('/workspace','GET',undefined,cookies.placement)).data;
    assert.ok(placement.enrolments.length);assert.equal(placement.leads.length,0);assert.equal(placement.payments.length,0);
    assert.ok(placement.enrolments.every((row:any)=>!('total_fee' in row)&&!('paid' in row)));
    assert.equal((await request('/enrolments/1','PATCH',{progress:55,placement:'Interview ready'},cookies.placement)).status,403);
    assert.equal((await request('/payments','POST',{},cookies.placement)).status,403);
    assert.equal((await request('/crm/records/lead/1','GET',undefined,cookies.placement)).status,403);
    const counsellorWorkspace=(await request('/workspace','GET',undefined,counsellor)).data;
    assert.ok(counsellorWorkspace.access.modules.includes('course_tracking'));
    for(const module of ['placements','reports','forecasts','team','audit'])assert.ok(!counsellorWorkspace.access.modules.includes(module));
    assert.ok(counsellorWorkspace.access.modules.includes('fees'));
    assert.ok(counsellorWorkspace.access.modules.includes('catalogue'));
    assert.ok(counsellorWorkspace.enrolments.every((row:any)=>'total_fee' in row&&'paid' in row));
    assert.equal((await request('/crm/exports','POST',{module:'leads'},counsellor)).status,403);
    assert.equal((await request('/CRM/EXPORTS/','POST',{module:'leads'},counsellor)).status,403);
    assert.equal((await request('/crm/exports','POST',{module:'leads'},cookies.sales_manager)).status,200);
    assert.equal((await request('/crm/workspace','GET',undefined,cookies.finance)).status,403);
    assert.equal((await request('/crm/workspace','GET',undefined,cookies.placement)).status,403);
    assert.equal((await request('/leads/2/enrol/','POST',{},cookies.marketing)).status,403);
    assert.equal((await request('/LEADS/2/ENROL/','POST',{},cookies.marketing)).status,403);
    assert.equal((await request('/CRM/LEADS/2/CONVERT/','POST',{},cookies.marketing)).status,403);
    const marketing=(await request('/workspace','GET',undefined,cookies.marketing)).data;
    assert.equal(marketing.enrolments.length,0);assert.equal(marketing.payments.length,0);assert.equal(marketing.crm.contacts.length,0);
    assert.equal((await request('/crm/leads/2/conversion','GET',undefined,cookies.marketing)).status,403);
    assert.equal((await request('/crm/contacts','POST',{},cookies.marketing)).status,403);
    assert.equal((await request('/crm/exports','POST',{module:'fees'},cookies.marketing)).status,403);
    assert.equal((await request('/crm/exports','POST',{module:'reports'},cookies.marketing)).status,403);
    assert.equal((await request('/crm/exports','POST',{module:'leads'},cookies.marketing)).status,403);
    assert.equal((await request('/crm/activities','POST',{entity:'contact'},cookies.marketing)).status,403);
    assert.equal((await request('/users','POST',{name:'Invalid',email:'invalid-team@example.com',password:'TeamTesting@2026',access_profile:'superuser'},admin)).status,400);
  });
  await t.test('only another administrator can reset passwords and resets revoke target sessions',async()=>{
    const body={current:'VellDemo@2026',password:'NewStudent@2026',confirm:'NewStudent@2026'};
    for(const cookie of [admin,counsellor,student])assert.equal((await request('/password','POST',body,cookie)).status,403);
    assert.equal((await request('/users/3/password','POST',body)).status,401);
    assert.equal((await request('/users/2/password','POST',body,counsellor)).status,403);
    assert.equal((await request('/users/3/password','POST',body,student)).status,403);
    assert.equal((await request('/users/1/password','POST',body,admin)).status,403);
    assert.equal((await request('/users/999999/password','POST',body,admin)).status,404);
    assert.equal((await request('/users/3/password','POST',{...body,current:'wrong'},admin)).status,403);
    assert.equal((await request('/users/3/password','POST',{...body,password:'short',confirm:'short'},admin)).status,400);
    assert.equal((await request('/users/3/password','POST',{...body,confirm:'MismatchPassword'},admin)).status,400);
    assert.equal((await request('/users/3/password','POST',{...body,password:'VellDemo@2026',confirm:'VellDemo@2026'},admin)).status,400);
    assert.equal((await request('/workspace','GET',undefined,student)).status,200);
    const second=await login('student');
    assert.equal((await request('/users/3/password','POST',body,admin)).status,200);
    assert.equal((await request('/workspace','GET',undefined,student)).status,401);
    assert.equal((await request('/workspace','GET',undefined,second)).status,401);
    assert.equal((await request('/workspace','GET',undefined,admin)).status,200);
    assert.equal((await request('/workspace','GET',undefined,counsellor)).status,200);
    assert.equal((await request('/login','POST',{email:'student@vellinfotech.demo',password:'VellDemo@2026'})).status,401);
    const r=await request('/login','POST',{email:'student@vellinfotech.demo',password:'NewStudent@2026'});assert.equal(r.status,200);
    const history=await request('/audit?entity=user&q=Password%20reset','GET',undefined,admin);
    assert.equal(history.data.total,1);
    assert.equal(history.data.rows[0].actor_id,1);assert.equal(history.data.rows[0].entity_id,3);
    assert.deepEqual(history.data.rows[0].details,{});
    assert.ok(!JSON.stringify(history.data).includes(body.password));
    // Other administrators are managed through the same flow, with self-reset still forbidden.
    assert.equal((await request('/users','POST',{name:'Second Admin',email:'second-admin@example.com',password:'SecondAdmin@2026',role:'admin'},admin)).status,201);
    const accounts=await request('/workspace','GET',undefined,admin);
    const other=accounts.data.users.find((u:any)=>u.email==='second-admin@example.com');
    const reset={...body,password:'OtherAdmin@2026',confirm:'OtherAdmin@2026'};
    assert.equal((await request(`/users/${other.id}/password`,'POST',reset,admin)).status,200);
    assert.equal((await request('/login','POST',{email:other.email,password:reset.password})).status,200);
    assert.equal((await request('/users/3','PATCH',{active:false},admin)).status,200);
    assert.equal((await request('/workspace','GET',undefined,r.cookie)).status,401);
    assert.equal((await request('/users/3/password','POST',{...body,password:'InactiveUser@2026',confirm:'InactiveUser@2026'},admin)).status,200);
    assert.equal((await request('/login','POST',{email:'student@vellinfotech.demo',password:'InactiveUser@2026'})).status,401);
    assert.equal((await request('/logout','POST',{},counsellor)).status,200);
    assert.equal((await request('/workspace','GET',undefined,counsellor)).status,401);
  });
});

test('PostgreSQL enforces case-insensitive email uniqueness, business checks, and audit immutability',async()=>{
  const database=new PrismaClient();
  try {
    await assert.rejects(database.$executeRawUnsafe("INSERT INTO users (name,email,password,role) VALUES ('Duplicate','ADMIN@VELLINFOTECH.DEMO','unused','admin')"));
    await assert.rejects(database.$executeRawUnsafe("INSERT INTO users (name,email,password,role) VALUES ('Invalid','invalid-role@example.com','unused','invalid')"));
    const auditRows=await database.$queryRawUnsafe<Array<{id: number}>>('SELECT id FROM audit ORDER BY id LIMIT 1');
    const auditRow=auditRows[0];
    assert.ok(auditRow, 'Expected an audit event from the CRM workflows.');
    await assert.rejects(database.$executeRawUnsafe('UPDATE audit SET action=$1 WHERE id=$2','tamper',auditRow.id));
    await assert.rejects(database.$executeRawUnsafe('DELETE FROM audit WHERE id=$1',auditRow.id));
  } finally {await database.$disconnect();}
});

test('invalid access profiles fail closed and exports are independent of module viewing',()=>{
  for(const member of [{role:'unknown'},{role:'admin',access_profile:'does-not-exist'},{role:'counsellor',access_profile:'administrator'},{role:'student',access_profile:'finance'}])assert.equal(accessFor(member),undefined);
  assert.equal(actionAllowed({role:'counsellor'},'export'),false);
  assert.equal(actionAllowed({role:'counsellor',access_profile:'marketing'},'export'),false);
  assert.equal(actionAllowed({role:'admin',access_profile:'sales_manager'},'export'),true);
  assert.equal(actionAllowed({role:'admin'},'export'),true);
});
