import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { PrismaClient } from '@prisma/client';

if (!process.env.CRM_TEST_SCHEMA || !process.env.TEST_DATABASE_URL) {
  throw new Error('Run backend tests with npm test to use an isolated PostgreSQL schema.');
}
process.env.NODE_ENV='test';
await import('../src/database/seeds/seed.js');
const {hashPassword}=await import('../src/database/db.js');
const fixture=new PrismaClient();
const studentRows=await fixture.$queryRawUnsafe<Array<{id: number}>>('INSERT INTO users (name,email,password,role) VALUES ($1,$2,$3,$4) RETURNING id','Other Student','other.student@example.com',hashPassword('VellDemo@2026'),'student');
const studentRow=studentRows[0];
assert.ok(studentRow, 'Expected the student fixture to be created.');
const student2=Number(studentRow.id);
const enrolmentRows=await fixture.$queryRawUnsafe<Array<{id: number}>>("INSERT INTO enrolments (student_id,course_id,counsellor_id,batch,start_date,total_fee) VALUES ($1,1,2,'Other batch','2026-10-01',45000) RETURNING id",student2);
const enrolmentRow=enrolmentRows[0];
assert.ok(enrolmentRow, 'Expected the enrolment fixture to be created.');
const enrolment2=Number(enrolmentRow.id);
await fixture.$disconnect();
const port=51000+Math.floor(Math.random()*6000);
const child=spawn(process.execPath,['--import','tsx','src/server.ts'],{cwd:process.cwd(),env:{...process.env,PORT:String(port)},stdio:['ignore','pipe','pipe']});
let output='';child.stdout.on('data',d=>output+=String(d));child.stderr.on('data',d=>output+=String(d));
await new Promise<void>((resolve,reject)=>{const timer=setTimeout(()=>{clearInterval(poll);reject(Error(output));},20000);const poll=setInterval(()=>{if(output.includes('http://localhost:')){clearTimeout(timer);clearInterval(poll);resolve();}},50);child.once('exit',code=>{clearTimeout(timer);clearInterval(poll);reject(Error(`Server exited ${code}: ${output}`));});});
after(async()=>{child.kill();await new Promise(resolve=>child.exitCode!==null?resolve(null):child.once('exit',resolve));});
async function request(path:string,method='GET',body?:unknown,cookie='') {const r=await fetch(`http://127.0.0.1:${port}/api${path}`,{method,headers:{'content-type':'application/json','x-crm-request':'1',cookie},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]||''};}
async function login(email:string){const r=await request('/login','POST',{email,password:'VellDemo@2026'});assert.equal(r.status,200);return r.cookie;}
const today=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'});
test('trainer and student learning workflow is scoped, versioned, and tracked daily',async t=>{
  const admin=await login('admin@vellinfotech.demo'),student=await login('student@vellinfotech.demo'),otherStudent=await login('other.student@example.com'),sales=await login('counsellor@vellinfotech.demo');
  let trainer='',otherTrainer='',trainerId=0,otherTrainerId=0,taskId=0,fileId=0;
  await t.test('administrator provisions trainers and controls enrolment mapping',async()=>{
    assert.equal((await request('/learning')).status,401);
    assert.equal((await request('/learning','GET',undefined,sales)).status,403);
    for(const [name,email] of [['Trainer One','trainer.one@example.com'],['Trainer Two','trainer.two@example.com']])assert.equal((await request('/users','POST',{name,email,password:'VellDemo@2026',access_profile:'trainer'},admin)).status,201);
    trainer=await login('trainer.one@example.com');otherTrainer=await login('trainer.two@example.com');
    const users=(await request('/workspace','GET',undefined,admin)).data.users;
    trainerId=users.find((u:any)=>u.email==='trainer.one@example.com').id;otherTrainerId=users.find((u:any)=>u.email==='trainer.two@example.com').id;
    assert.equal((await request('/learning/enrolments/1/trainer','PATCH',{trainer_id:trainerId,class_days:['Monday','Tuesday','Wednesday','Thursday','Friday'],start_time:'09:30',end_time:'11:00'},student)).status,403);
    assert.equal((await request('/learning/enrolments/1/trainer','PATCH',{trainer_id:2},admin)).status,400);
    assert.equal((await request('/learning/enrolments/1/trainer','PATCH',{trainer_id:trainerId,class_days:['Monday','Tuesday','Wednesday','Thursday','Friday'],start_time:'09:30',end_time:'11:00'},admin)).status,200);
    const schedulePath='/learning/enrolments/1/trainer';
    assert.equal((await request(schedulePath,'PATCH',{trainer_id:trainerId,batch_timing:'Mon-Fri, 9:30 AM-11:00 AM'},trainer)).status,403);
    for(const invalid of [null,42,'x'.repeat(101)])assert.equal((await request(schedulePath,'PATCH',{trainer_id:trainerId,batch_timing:invalid},admin)).status,400);
    assert.equal((await request(schedulePath,'PATCH',{trainer_id:trainerId,class_days:['Monday','Tuesday','Wednesday','Thursday','Friday'],start_time:'09:30',end_time:'11:00'},admin)).status,200);
    assert.equal((await request(schedulePath,'PATCH',{trainer_id:trainerId,class_days:['Monday','Tuesday','Wednesday','Thursday','Friday'],start_time:'09:30',end_time:'11:00'},admin)).status,200);
    const studentCourse=(await request('/workspace','GET',undefined,student)).data.enrolments.find((e:any)=>e.id===1);
    assert.equal(studentCourse.batch_timing,'Monday, Tuesday, Wednesday, Thursday, Friday · 09:30–11:00 IST');
    assert.equal((await request(`/learning/enrolments/${enrolment2}/trainer`,'PATCH',{trainer_id:otherTrainerId,class_days:['Sunday'],start_time:'13:00',end_time:'14:00'},admin)).status,200);
    const workspace=(await request('/workspace','GET',undefined,trainer)).data;
    assert.equal(workspace.learning.roster.length,1);assert.equal(workspace.learning.roster[0].student_id,3);
    assert.equal(workspace.leads.length,0);assert.equal(workspace.payments.length,0);assert.equal(workspace.users.length,0);assert.equal(workspace.learning.trainers.length,0);
  });
  await t.test('trainers see and update progress only for their assigned enrolments',async()=>{
    const roster=(await request('/learning','GET',undefined,trainer)).data.roster;
    assert.equal(roster.length,1);assert.equal(roster[0].trainer_id,trainerId);
    assert.equal(roster[0].email,'student@vellinfotech.demo');assert.equal(typeof roster[0].progress,'number');
    assert.equal(roster[0].total_fee,undefined);assert.equal(roster[0].paid,undefined);
    const path='/learning/enrolments/1/progress';
    assert.equal((await request(path,'PATCH',{progress:40},student)).status,403);
    assert.equal((await request(path,'PATCH',{progress:40},otherTrainer)).status,404);
    for(const progress of [-1,101,1.5,'',true,null,'invalid'])assert.equal((await request(path,'PATCH',{progress},trainer)).status,400);
    assert.equal((await request(path,'PATCH',{progress:40,placement:'Placed'},trainer)).status,400);
    const before=(await request('/workspace','GET',undefined,student)).data.enrolments.find((e:any)=>e.id===1);
    assert.equal((await request(path,'PATCH',{progress:40},trainer)).status,200);
    const after=(await request('/workspace','GET',undefined,student)).data.enrolments.find((e:any)=>e.id===1);
    assert.equal(after.progress,40);assert.equal(after.placement,before.placement);assert.equal(after.total_fee,before.total_fee);
  });
  await t.test('trainer messages reach only the selected student and track reading',async()=>{
    const body={enrolment_id:1,subject:'Practice notes',body:'Review chapter two before our next class.'};
    assert.equal((await request('/learning/messages','POST',body,student)).status,403);
    assert.equal((await request('/learning/messages','POST',body,sales)).status,403);
    assert.equal((await request('/learning/messages','POST',body,otherTrainer)).status,404);
    assert.equal((await request('/learning/messages','POST',{...body,body:' '},trainer)).status,400);
    assert.equal((await request('/learning/messages','POST',{...body,subject:'x'.repeat(151)},trainer)).status,400);
    assert.equal((await request('/learning/messages','POST',{...body,message_type:'Invalid'},trainer)).status,400);
    assert.equal((await request('/learning/messages','POST',{...body,message_type:'Leave notice',leave_from:'2026-10-28',leave_to:'2026-10-27'},trainer)).status,400);
    const pdf=Buffer.from('%PDF-1.4\nClass notes');
    const withFile=await request('/learning/messages','POST',{...body,message_type:'Leave notice',leave_from:'2026-10-27',leave_to:'2026-10-28',files:[{name:'notes.pdf',data:pdf.toString('base64')}]},trainer);
    assert.equal(withFile.status,201);
    const leave=(await request('/learning','GET',undefined,student)).data.messages.find((m:any)=>m.id===withFile.data.id);
    assert.equal(leave.message_type,'Leave notice');
    assert.equal(leave.leave_from,'2026-10-27');
    assert.equal(leave.files.length,1);
    assert.equal(leave.files[0].content,undefined);
    for(const [cookie,expected] of [[trainer,200],[student,200],[otherStudent,404],[otherTrainer,404],[admin,403]] as const) {
      const download=await fetch(`http://127.0.0.1:${port}/api/learning/message-files/${leave.files[0].id}`,{headers:{cookie}});
      assert.equal(download.status,expected);
      if(expected===200)assert.deepEqual(Buffer.from(await download.arrayBuffer()),pdf);
    }
    const sent=await request('/learning/messages','POST',body,trainer);
    assert.equal(sent.status,201);
    const messageId=sent.data.id;
    assert.ok((await request('/learning/notifications','GET',undefined,student)).data.rows.some((n:any)=>n.id===messageId&&n.kind==='message'));
    assert.ok(!(await request('/learning/notifications','GET',undefined,trainer)).data.rows.some((n:any)=>n.id===messageId));
    const notification=(await request('/learning/notifications','GET',undefined,student)).data.rows.find((n:any)=>n.id===messageId);
    assert.equal((await request('/learning/notifications/read','POST',{key:notification.notification_key},otherStudent)).status,404);
    assert.equal((await request('/learning/notifications/read','POST',{key:notification.notification_key},student)).status,200);
    assert.equal((await request(`/learning/messages/${messageId}`,'GET',undefined,student)).data.read_at,null);
    const inbox=(await request('/learning','GET',undefined,student)).data.messages;
    assert.equal(inbox.find((m:any)=>m.id===messageId)?.body,body.body);
    assert.equal(inbox.find((m:any)=>m.id===messageId)?.read_at,null);
    for(const cookie of [otherStudent,otherTrainer]) {
      assert.ok(!(await request('/learning','GET',undefined,cookie)).data.messages.some((m:any)=>m.id===messageId));
    }
    const readPath=`/learning/messages/${messageId}/read`;
    assert.equal((await request(readPath,'POST',{},otherStudent)).status,404);
    assert.equal((await request(readPath,'POST',{},trainer)).status,403);
    assert.equal((await request(readPath,'POST',{},student)).status,200);
    assert.equal((await request(readPath,'POST',{},student)).status,200);
    const history=(await request('/learning','GET',undefined,trainer)).data.messages;
    assert.ok(history.find((m:any)=>m.id===messageId)?.read_at);
    assert.ok((await request('/learning/notifications','GET',undefined,trainer)).data.rows.some((n:any)=>n.id===messageId&&n.kind==='seen'));
    assert.ok(!(await request('/learning/notifications','GET',undefined,student)).data.rows.some((n:any)=>n.id===messageId));
    assert.ok(!(await request('/learning/notifications','GET',undefined,otherTrainer)).data.rows.some((n:any)=>n.id===messageId));
    const acknowledge=`/learning/messages/${messageId}/acknowledge`;
    assert.equal((await request(acknowledge,'POST',{},otherTrainer)).status,404);
    assert.equal((await request(acknowledge,'POST',{},student)).status,404);
    assert.equal((await request(acknowledge,'POST',{},trainer)).status,200);
    assert.equal((await request(acknowledge,'POST',{},trainer)).status,200);
    await request(readPath,'POST',{},student);
    assert.ok(!(await request('/learning/notifications','GET',undefined,trainer)).data.rows.some((n:any)=>n.id===messageId));
    const reply=await request(`/learning/messages/${messageId}/replies`,'POST',{body:'Can you explain chapter two?'},student);
    assert.equal(reply.status,201);
    assert.equal((await request(`/learning/messages/${messageId}/replies`,'POST',{body:'Impersonated reply'},otherStudent)).status,404);
    const conversation=(await request(`/learning/messages/${messageId}`,'GET',undefined,trainer)).data;
    assert.equal(conversation.replies[0].body,'Can you explain chapter two?');
    const trainerThread=(await request('/learning/messages','GET',undefined,trainer)).data.find((m:any)=>m.id===messageId);
    const studentThread=(await request('/learning/messages','GET',undefined,student)).data.find((m:any)=>m.id===messageId);
    assert.equal(Number(trainerThread.unread_reply_count),1);
    assert.equal(Number(studentThread.unread_reply_count),0);
    assert.equal(trainerThread.last_reply_body,'Can you explain chapter two?');
    const replyNotice=(await request('/learning/notifications','GET',undefined,trainer)).data.rows.find((n:any)=>n.kind==='reply');
    assert.ok(replyNotice);
    assert.equal((await request('/learning/notifications/read','POST',{key:replyNotice.notification_key},trainer)).status,200);
    assert.equal((await request('/learning/messages','POST',{...body,message_type:'Announcement',recipient_scope:'all'},trainer)).data.count,1);
    assert.equal((await request('/learning/messages','POST',{...body,message_type:'Notes',recipient_scope:'all'},trainer)).status,400);
    assert.equal((await request('/learning/messages','POST',{...body,enrolment_id:enrolment2,message_type:'Announcement',recipient_scope:'batch'},trainer)).status,409);
  });
  await t.test('assigned trainers alone update course tracking visible to students and sales staff',async()=>{
    const path='/enrolments/1';
    for(const cookie of [admin,sales,student,otherStudent])
      assert.equal((await request(path,'PATCH',{progress:60},cookie)).status,403);
    assert.equal((await request(path,'PATCH',{progress:60},otherTrainer)).status,404);
    for(const progress of [-1,101,1.5,null,true,''])
      assert.equal((await request(path,'PATCH',{progress},trainer)).status,400);
    assert.equal((await request(path,'PATCH',{progress:60,placement:'Placed'},trainer)).status,400);
    const own=(await request('/workspace','GET',undefined,trainer)).data;
    assert.equal(own.enrolments.length,1);
    assert.equal(own.enrolments[0].id,1);
    assert.ok(!('total_fee' in own.enrolments[0]));
    for(const [progress,status] of [[0,'Not started'],[60,'In progress'],[100,'Completed']]) {
      assert.equal((await request(path,'PATCH',{progress},trainer)).status,200);
      for(const cookie of [student,admin,sales]) {
        const workspace=(await request('/workspace','GET',undefined,cookie)).data;
        const row=workspace.enrolments.find((e:any)=>e.id===1);
        assert.equal(row.progress,progress);assert.equal(row.course_status,status);
        assert.ok(!workspace.access.write.includes('course_tracking'));
      }
      const other=(await request('/workspace','GET',undefined,otherStudent)).data;
      assert.ok(other.enrolments.every((e:any)=>e.id!==1));
    }
  });
  await t.test('only the mapped trainer can create work with valid dates and instructions',async()=>{
    const b={enrolment_id:1,title:'Build a Python report',instructions:'Submit source code and explain your result.',assigned_on:today,due_date:today,priority:'High'};
    assert.equal((await request('/learning/tasks','POST',b,student)).status,403);
    assert.equal((await request('/learning/tasks','POST',b,otherTrainer)).status,404);
    assert.equal((await request('/learning/tasks','POST',{...b,due_date:'2026-02-30'},trainer)).status,400);
    assert.equal((await request('/learning/tasks','POST',{...b,instructions:''},trainer)).status,400);
    assert.equal((await request('/learning/tasks','POST',{...b,assigned_on:'2026-02-01',due_date:'2026-01-01'},trainer)).status,400);
    for(const files of [[{name:'bad.exe',data:'aA=='}],[{name:'../notes.txt',data:'aA=='}],[{name:'notes.txt',data:'invalid'}],Array.from({length:4},()=>({name:'notes.txt',data:'aA=='}))])
      assert.equal((await request('/learning/tasks','POST',{...b,files},trainer)).status,400);
    const reference=Buffer.from('A'.repeat(50000));
    const created=await request('/learning/tasks','POST',{...b,files:[{name:'reference.txt',data:reference.toString('base64')}]},trainer);assert.equal(created.status,201);taskId=created.data.id;
    const detail=(await request(`/learning/tasks/${taskId}`,'GET',undefined,student)).data;
    assert.equal(detail.files.length,1);
    assert.equal(detail.files[0].name,'reference.txt');
    assert.equal(detail.files[0].content,undefined);
    for(const [cookie,expected] of [[student,200],[trainer,200],[admin,200],[otherStudent,404],[otherTrainer,404]] as const) {
      const download=await fetch(`http://127.0.0.1:${port}/api/learning/task-files/${detail.files[0].id}`,{headers:{cookie}});
      assert.equal(download.status,expected);
      if(expected===200) {
        assert.equal(download.headers.get('x-content-type-options'),'nosniff');
        assert.match(download.headers.get('content-disposition')||'',/reference.txt/);
        assert.deepEqual(Buffer.from(await download.arrayBuffer()),reference);
      }
    }
    for(const cookie of [otherStudent,otherTrainer])assert.equal((await request(`/learning/tasks/${taskId}`,'GET',undefined,cookie)).status,404);
    assert.equal((await request('/learning','GET',undefined,otherTrainer)).data.tasks.length,0);
  });
  await t.test('student starts, submits files, and duplicate or stale actions are rejected',async()=>{
    assert.equal((await request(`/learning/tasks/${taskId}/start`,'POST',{revision:1},trainer)).status,403);
    assert.equal((await request(`/learning/tasks/${taskId}/start`,'POST',{revision:1},student)).status,200);
    assert.equal((await request(`/learning/tasks/${taskId}/start`,'POST',{revision:1},student)).status,409);
    const path=`/learning/tasks/${taskId}/submissions`;
    for(const b of [{},{url:'javascript:alert(1)'},{files:[{name:'app.exe',data:'aA=='}]},{files:[{name:'notes.txt',data:'invalid'}]},{files:[{name:'../notes.txt',data:'aA=='}]},{files:Array.from({length:4},()=>({name:'note.txt',data:'aA=='}))}])assert.equal((await request(path,'POST',{revision:2,...b},student)).status,400);
    const file=Buffer.from('A'.repeat(50000));
    const b={revision:2,body:'My first solution',url:'https://github.com/example/solution',files:[{name:'solution.txt',data:file.toString('base64')}]};
    assert.equal((await request(path,'POST',b,student)).status,201);
    assert.equal((await request(path,'POST',b,student)).status,409);
    const detail=(await request(`/learning/tasks/${taskId}`,'GET',undefined,trainer)).data;
    assert.equal(detail.task.status,'Submitted');assert.equal(detail.task.revision,3);assert.equal(detail.submissions.length,1);fileId=detail.submissions[0].files[0].id;
    const download=await fetch(`http://127.0.0.1:${port}/api/learning/files/${fileId}`,{headers:{cookie:trainer}});
    assert.equal(download.status,200);assert.match(download.headers.get('content-disposition')||'',/attachment/);assert.equal(download.headers.get('x-content-type-options'),'nosniff');assert.equal((await download.arrayBuffer()).byteLength,50000);
    assert.equal((await request(`/learning/files/${fileId}`,'GET',undefined,otherStudent)).status,404);
    assert.equal((await request(`/learning/files/${fileId}`,'GET',undefined,otherTrainer)).status,404);
    assert.equal((await request(`/users/${trainerId}`,'PATCH',{active:false},admin)).status,409);
  });
  await t.test('review feedback and resubmissions preserve history and prevent impersonation',async()=>{
    const path=`/learning/tasks/${taskId}/review`;
    assert.equal((await request(path,'POST',{revision:3,decision:'Approved'},student)).status,403);
    assert.equal((await request(path,'POST',{revision:3,decision:'Approved'},otherTrainer)).status,404);
    assert.equal((await request(path,'POST',{revision:3,decision:'Changes requested'},trainer)).status,400);
    assert.equal((await request(path,'POST',{revision:3,decision:'Changes requested',feedback:'Add tests',score:50},trainer)).status,400);
    assert.equal((await request(path,'POST',{revision:3,decision:'Changes requested',feedback:'Please add tests.'},trainer)).status,200);
    assert.equal((await request(`/learning/tasks/${taskId}/submissions`,'POST',{revision:3,body:'Updated'},student)).status,409);
    assert.equal((await request(`/learning/tasks/${taskId}/submissions`,'POST',{revision:4,body:'Updated solution with tests.'},student)).status,201);
    for(const score of [101,-1,0.5])assert.equal((await request(path,'POST',{revision:5,decision:'Approved',score},trainer)).status,400);
    assert.equal((await request(path,'POST',{revision:5,decision:'Approved',feedback:'Good work.',score:0},trainer)).status,200);
    const detail=(await request(`/learning/tasks/${taskId}`,'GET',undefined,student)).data;
    assert.equal(detail.task.status,'Completed');assert.equal(detail.submissions.length,2);assert.equal(detail.submissions[0].score,0);assert.equal(detail.submissions[0].reviewer,'Trainer One');assert.equal(detail.submissions[1].feedback,'Please add tests.');assert.equal(detail.submissions[1].files[0].id,fileId);
    assert.equal((await request(`/learning/tasks/${taskId}/submissions`,'POST',{revision:6,body:'Changed after approval'},student)).status,409);
    assert.equal((await request(`/learning/tasks/${taskId}/cancel`,'POST',{revision:6},trainer)).status,409);
  });
  await t.test('daily activity reflects actual events in IST and cannot be rewritten',async()=>{
    const learning=(await request('/learning','GET',undefined,student)).data;
    assert.equal(learning.roster.length,0);assert.equal(learning.trainers.length,0);assert.equal(learning.events.length,6);
    assert.deepEqual(learning.events.map((e:any)=>e.kind),['Completed','Submitted','Changes requested','Submitted','Started','Assigned']);
    for(const e of learning.events){const date=new Date(e.created_at.replace(' ','T')+'Z').toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'});assert.equal(e.activity_date,date);}
    assert.equal((await request('/learning','GET',undefined,otherStudent)).data.events.length,0);
    const audit=await request('/audit?entity=learning_task','GET',undefined,admin);assert.equal(audit.status,200);assert.equal(audit.data.total,6);assert.ok(!JSON.stringify(audit.data).includes('My first solution'));
    const verification=new PrismaClient();
    await assert.rejects(verification.$executeRawUnsafe('UPDATE learning_events SET kind=$1 WHERE id=$2','Changed',learning.events[0].id));
    await assert.rejects(verification.$executeRawUnsafe('DELETE FROM learning_events WHERE id=$1',learning.events[0].id));
    await verification.$disconnect();
  });
  await t.test('cancellation and trainer reassignment retain original task ownership',async()=>{
    const b={enrolment_id:1,title:'Optional practice',instructions:'Practice if needed.',assigned_on:today,due_date:today};
    const created=await request('/learning/tasks','POST',b,trainer);assert.equal(created.status,201);
    const path=`/learning/tasks/${created.data.id}`;
    assert.equal((await request(path+'/cancel','POST',{revision:1},student)).status,403);
    assert.equal((await request(path+'/cancel','POST',{revision:1},otherTrainer)).status,404);
    assert.equal((await request(path+'/cancel','POST',{revision:1},trainer)).status,200);
    assert.equal((await request(path+'/start','POST',{revision:2},student)).status,409);
    assert.equal((await request('/learning/enrolments/1/trainer','PATCH',{trainer_id:otherTrainerId,class_days:['Monday'],start_time:'09:30',end_time:'11:00'},admin)).status,200);
    assert.equal((await request('/learning/tasks','POST',b,trainer)).status,404);
    assert.equal((await request(`/learning/tasks/${taskId}`,'GET',undefined,trainer)).status,200);
    assert.equal((await request(`/learning/tasks/${taskId}`,'GET',undefined,otherTrainer)).status,404);
    const next=await request('/learning/tasks','POST',b,otherTrainer);assert.equal(next.status,201);
    const row=(await request(`/learning/tasks/${next.data.id}`,'GET',undefined,student)).data.task;
    assert.equal(row.trainer_id,otherTrainerId);
  });
});
