import assert from 'node:assert/strict';
import { after, mock, test } from 'node:test';
import { randomBytes, scryptSync } from 'node:crypto';

// These tests replace the database boundary and never connect to PostgreSQL.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ||= 'postgresql://unused:unused@127.0.0.1:1/unused';
process.env.WEBSITE_LEAD_API_KEY = 'routing-test-key-'.repeat(3);
const { db, hashPassword, verifyPassword } = await import('../src/database/db.js');
let user = { id: 1, name: 'Administrator', email: 'admin@example.test', role: 'admin', access_profile: 'administrator' };
const getMock = mock.method(db, 'get', async (sql: string) => {
  if (sql.includes('FROM sessions s JOIN users u')) return user;
  if (sql === 'SELECT * FROM enrolments WHERE id=?') return { id: 1, student_id: 2, trainer_id: 4, progress: 35 };
  if (sql.includes('COUNT(*) total FROM audit')) return { total: 0 };
  if (sql.includes('FROM users u LEFT JOIN user_profiles')) return { ...user, phone: '', active_sessions: 1 };
  if (sql.includes('WHERE m.id=?')) return {id:'message',sender_id:4,student_id:2,subject:'Notes',body:'Example',files:[]};
  if (sql.includes('FROM learning_files f JOIN learning_submissions')) return { name: 'sample.txt', content: Buffer.from('Example submission'), task_id: 3 };
  if (sql.includes('FROM learning_task_files WHERE id=')) return { name: 'reference.txt', content: Buffer.from('Task reference'), task_id: 3 };
  if (sql.includes('FROM learning_message_files f')) return {name:'notes.pdf',content:Buffer.from('%PDF-1.4\nExample'),sender_id:4,student_id:2};
  if (sql.includes('FROM learning_tasks t JOIN users s') && sql.includes('WHERE t.id=?')) return { id: 3, student_id: 2, trainer_id: 4 };
  return undefined;
});
const allMock = mock.method(db, 'all', async () => []);
mock.method(db, 'execute', async () => ({ changes: 1, id: 1 }));
const { app } = await import('../src/app.js');
const server = app.listen(0, '127.0.0.1');
await new Promise<void>(resolve => server.once('listening', resolve));
const address = server.address();
assert.ok(address && typeof address !== 'string');
const base = `http://127.0.0.1:${address.port}`;
after(async () => {
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  mock.restoreAll();
  await db.disconnect();
});

async function request(path: string, options: { method?: string; body?: unknown; authenticated?: boolean; headers?: Record<string, string> } = {}) {
  const response = await fetch(base + path, {
    method: options.method ?? 'GET',
    headers: {
      'content-type': 'application/json', 'x-crm-request': '1',
      ...(options.authenticated === false ? {} : { cookie: 'crm_session=test-session' }),
      ...options.headers,
    },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
  return { status: response.status, body: await response.json() };
}

test('attendance routes enforce their own permission instead of batch management writes', async () => {
  const original = user;
  try {
    user = { ...original, id: 4, role: 'counsellor', access_profile: 'trainer' };
    // Reaching the service returns its missing-batch 404, rather than an ACL 403.
    assert.equal((await request('/api/batches/10/attendance?date=2020-01-03')).status, 404);
    assert.equal((await request('/api/batches/10', { method: 'PATCH', body: {} })).status, 403);
    for (const member of [
      { role: 'counsellor', access_profile: 'counsellor' },
      { role: 'student', access_profile: 'student' },
      { role: 'admin', access_profile: 'finance' },
    ]) {
      user = { ...original, ...member };
      assert.equal((await request('/api/batches/10/attendance?date=2020-01-03')).status, 403);
      assert.equal((await request('/api/batches/10/attendance', { method: 'PUT', body: {} })).status, 403);
    }
  } finally { user = original; }
});

test('course transfer endpoint is restricted to administrator approval permission', async () => {
  const original = user;
  try {
    for (const member of [{ role: 'counsellor', access_profile: 'counsellor' }, { role: 'admin', access_profile: 'finance' }, { role: 'admin', access_profile: 'sales_manager' }, { role: 'student', access_profile: 'student' }]) {
      user = { ...original, ...member };
      assert.equal((await request('/api/enrolments/1/transfer', { method: 'POST', body: {} })).status, 403);
    }
    user = original;
    assert.equal((await request('/api/enrolments/1/transfer', { method: 'POST', body: {} })).status, 400);
  } finally { user = original; }
});

test('placement routes require access and forbid cross-role profile edits', async () => {
  const original = user;
  try {
    for (const member of [{ role: 'counsellor', access_profile: 'counsellor' }, { role: 'admin', access_profile: 'finance' }]) {
      user = { ...original, ...member };
      assert.equal((await request('/api/placements')).status, 403);
      assert.equal((await request('/api/placements/7/resume')).status, 403);
    }
    user = { ...original, role: 'student', access_profile: 'student' };
    assert.equal((await request('/api/placements/7/review', { method: 'PUT', body: {} })).status, 403);
    assert.equal((await request('/api/placements/interviewers')).status, 403);
    assert.equal((await request('/api/placements/jobs')).status, 403);
    assert.equal((await request('/api/placements/candidates')).status, 403);
    assert.equal((await request('/api/placements/applications')).status, 200);
    assert.equal((await request('/api/placements/applications', { method: 'POST', body: {} })).status, 403);
    assert.equal((await request('/api/placements/7/interviews', { method: 'POST', body: {} })).status, 403);
    user = { ...original, role: 'counsellor', access_profile: 'trainer' };
    assert.equal((await request('/api/placements/7/interviews', { method: 'POST', body: {} })).status, 403);
    user = { ...original, access_profile: 'placement' };
    assert.equal((await request('/api/placements/interviewers')).status, 200);
    assert.equal((await request('/api/placements/jobs')).status, 200);
    assert.equal((await request('/api/placements/candidates')).status, 200);
    assert.equal((await request('/api/placements/applications')).status, 200);
    assert.equal((await request('/api/placements/jobs', { method: 'POST', body: {} })).status, 400);
    assert.equal((await request('/api/placements/7/interviews', { method: 'POST', body: {} })).status, 400);
    assert.equal((await request('/api/placements/7/student', { method: 'PUT', body: {} })).status, 403);
    assert.equal((await request('/api/placements/7/training', { method: 'PUT', body: {} })).status, 403);
    assert.equal((await request('/api/placements')).status, 200);
  } finally { user = original; }
});

test('recorded demo routes are visible only to sales roles', async () => {
  const original = user;
  try {
    for (const member of [
      { role: 'admin', access_profile: 'administrator' },
      { role: 'admin', access_profile: 'sales_manager' },
      { role: 'counsellor', access_profile: 'counsellor' },
    ]) {
      user = { ...original, ...member };
      assert.deepEqual(await request('/api/recorded-demos'), { status: 200, body: [] });
    }
    for (const member of [
      { role: 'counsellor', access_profile: 'marketing' },
      { role: 'counsellor', access_profile: 'trainer' },
      { role: 'student', access_profile: 'student' },
    ]) {
      user = { ...original, ...member };
      assert.equal((await request('/api/recorded-demos')).status, 403);
      assert.equal((await request('/api/recorded-demos', { method: 'POST', body: {} })).status, 403);
    }
  } finally { user = original; }
});

test('feature routers preserve the HTTP contract after reorganization', async t => {
  await t.test('business activity excludes access and export events from counts, pages and exports', async () => {
    for (const path of ['/api/audit', '/api/audit?export=1']) {
      const getCalls = getMock.mock.calls.length;
      const allCalls = allMock.mock.calls.length;
      assert.equal((await request(path)).status, 200);
      const queries = [
        ...getMock.mock.calls.slice(getCalls),
        ...allMock.mock.calls.slice(allCalls),
      ].map(call => String(call.arguments[0])).filter(sql => sql.includes('FROM audit'));
      assert.equal(queries.length, 3);
      for (const sql of queries) assert.ok(sql.includes("a.entity NOT IN ('session', 'audit')"), sql);
    }
  });
  await t.test('current and legacy password hashes accept only the correct password', () => {
    const password = 'CompatibilityTest@2026';
    const saltHex = randomBytes(16).toString('hex');
    const legacyHash = `${saltHex}:${scryptSync(password, saltHex, 64).toString('hex')}`;
    for (const encoded of [hashPassword(password), legacyHash]) {
      assert.equal(verifyPassword(password, encoded), true);
      assert.equal(verifyPassword('wrong-password', encoded), false);
    }
    assert.equal(verifyPassword(password, 'invalid'), false);
  });
  await t.test('health stays public and private APIs require authentication', async () => {
    assert.deepEqual(await request('/api/health', { authenticated: false }), { status: 200, body: { status: 'ok' } });
    assert.equal((await request('/api/workspace', { authenticated: false })).status, 401);
  });
  await t.test('mutation origin checks run before authentication and feature routes', async () => {
    assert.equal((await request('/api/login', { method: 'POST', body: {}, authenticated: false, headers: { origin: 'https://foreign.example' } })).status, 403);
    const previous = process.env.PUBLIC_ORIGIN;
    process.env.PUBLIC_ORIGIN = 'https://crm.example.test';
    try {
      assert.equal((await request('/api/login', { method: 'POST', body: {}, authenticated: false, headers: { origin: 'https://crm.example.test' } })).status, 400);
      assert.equal((await request('/api/login', { method: 'POST', body: {}, authenticated: false, headers: { origin: 'https://foreign.example' } })).status, 403);
      assert.equal((await request('/api/login', { method: 'POST', body: {}, authenticated: false, headers: { origin: 'https://crm.example.test', 'x-crm-request': '0' } })).status, 403);
    } finally {
      if (previous === undefined) delete process.env.PUBLIC_ORIGIN;
      else process.env.PUBLIC_ORIGIN = previous;
    }
  });
  await t.test('login validation and failed sign-ins preserve error responses', async () => {
    assert.equal((await request('/api/login', { method: 'POST', body: {}, authenticated: false })).status, 400);
    const result = await request('/api/login', { method: 'POST', body: { email: 'missing@example.test', password: 'invalid-password' }, authenticated: false });
    assert.equal(result.status, 401);
    assert.equal(result.body.error, 'Email or password is incorrect.');
  });
  await t.test('authenticated read routes reach every dashboard service', async () => {
    for (const path of ['/api/me', '/api/workspace', '/api/profile', '/api/crm/workspace', '/api/learning', '/api/audit']) {
      assert.equal((await request(path)).status, 200, path);
    }
    assert.equal((await request('/api/me')).body.id, user.id);
    assert.deepEqual((await request('/api/crm/workspace')).body.contacts, []);
    assert.deepEqual((await request('/api/learning')).body.tasks, []);
  });
  await t.test('feature mutations still validate input and record visibility', async () => {
    const cases: Array<[string, string, number, unknown]> = [
      ['/api/leads', 'POST', 400, {}],
      ['/api/leads/999/notes', 'POST', 404, { body: 'Note' }],
      ['/api/leads/999/enrol', 'POST', 404, {}],
      ['/api/enrolments/invalid', 'PATCH', 403, {}],
      ['/api/payments', 'POST', 400, {}],
      ['/api/users', 'POST', 400, {}],
      ['/api/users/1/password', 'POST', 403, {}],
      ['/api/courses', 'POST', 400, {}],
      ['/api/profile', 'PATCH', 400, {}],
      ['/api/crm/accounts', 'POST', 400, {}],
      ['/api/crm/contacts', 'POST', 400, {}],
      ['/api/crm/deals', 'POST', 400, {}],
      ['/api/crm/activities', 'POST', 403, {}],
      ['/api/learning/tasks', 'POST', 400, {}],
      ['/api/password', 'POST', 403, {}],
    ];
    for (const [path, method, expected, body] of cases) {
      const result = await request(path, { method, body });
      assert.equal(result.status, expected, `${method} ${path}: ${JSON.stringify(result.body)}`);
      assert.equal(typeof result.body.error, 'string');
    }
    assert.equal((await request('/api/audit?unknown=value')).status, 400);
  });
  await t.test('website integration keeps its separate credential checks', async () => {
    const result = await request('/api/website/leads', { method: 'POST', body: {}, authenticated: false, headers: { 'x-crm-request': '' } });
    assert.equal(result.status, 401);
    assert.equal(result.body.error, 'Invalid website integration credentials.');
  });
  await t.test('attachment controllers preserve filenames, bytes, and download headers', async () => {
    const response = await fetch(base + '/api/learning/files/1', { headers: { cookie: 'crm_session=test-session' } });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-disposition') ?? '', /attachment; filename="?sample\.txt"?/);
    assert.equal(response.headers.get('content-type'), 'application/octet-stream');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(await response.text(), 'Example submission');
    const reference = await fetch(base + '/api/learning/task-files/1', { headers: { cookie: 'crm_session=test-session' } });
    assert.equal(reference.status, 200);
    assert.match(reference.headers.get('content-disposition') ?? '', /reference\.txt/);
    assert.equal(reference.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(await reference.text(), 'Task reference');
  });
  await t.test('message routes validate trainer input, assignment, and recipient access', async () => {
    const originalUser=user;
    const originalAll=db.all;
    let inserted=false,read=false;
    db.all=async (sql: string,...params: unknown[]) => {
      if(sql.includes('INSERT INTO learning_messages')) {
        assert.equal(params[1],4);
        assert.ok(['Notes','Announcement','Leave notice'].includes(String(params[4])));
        assert.equal(params[7],10);
        assert.equal(params[8],false);
        assert.equal(params[9],4);
        inserted=true;
        return [{id:params[0]}];
      }
      if(sql.startsWith('UPDATE learning_messages')) {
        assert.equal(params[1],2);
        read=true;
        return [{id:params[0]}];
      }
      return [];
    };
    try {
      user={...user,id:4,role:'counsellor',access_profile:'trainer'};
      assert.equal((await request('/api/learning/messages',{method:'POST',body:{enrolment_id:10,subject:'Notes',body:'Review chapter two.'}})).status,201);
      assert.ok(inserted);
      const message={enrolment_id:10,subject:'Notes',body:'Review chapter two.'};
      const pdf={name:'notes.pdf',data:Buffer.from('%PDF-1.4\nExample').toString('base64')};
      assert.equal((await request('/api/learning/messages',{method:'POST',body:{...message,message_type:'Announcement',files:[pdf]}})).status,201);
      assert.equal((await request('/api/learning/messages',{method:'POST',body:{...message,message_type:'Leave notice',leave_from:'2026-10-27',leave_to:'2026-10-28'}})).status,201);
      for(const invalid of [
        {message_type:'Unknown'},
        {message_type:'Leave notice'},
        {message_type:'Leave notice',leave_from:'2026-10-28',leave_to:'2026-10-27'},
        {message_type:'Notes',leave_from:'2026-10-27'},
        {files:[{...pdf,name:'script.exe'}]},
        {files:[{...pdf,data:Buffer.from('not a PDF').toString('base64')}]},
        {files:[pdf,pdf,pdf,pdf]},
      ]) assert.equal((await request('/api/learning/messages',{method:'POST',body:{...message,...invalid}})).status,400);
      assert.equal((await request('/api/learning/messages',{method:'POST',body:{enrolment_id:10,subject:'Notes',body:' '}})).status,400);
      assert.equal((await request('/api/learning/messages/test/read',{method:'POST',body:{}})).status,403);
      db.all=async()=>[];
      assert.equal((await request('/api/learning/messages',{method:'POST',body:{enrolment_id:99,subject:'Notes',body:'Hello'}})).status,404);
      user={...user,id:2,role:'student',access_profile:'student'};
      assert.equal((await request('/api/learning/messages',{method:'POST',body:{enrolment_id:10,subject:'Notes',body:'Hello'}})).status,403);
      assert.equal((await request('/api/learning/messages/missing/read',{method:'POST',body:{}})).status,404);
      db.all=async (sql: string,...params: unknown[])=>{assert.equal(params[1],2);read=true;return [{id:params[0]}];};
      assert.equal((await request('/api/learning/messages/test/read',{method:'POST',body:{}})).status,200);
      assert.ok(read);
    } finally { user=originalUser;db.all=originalAll; }
  });
  await t.test('PDF and Word downloads are private to trainer sender and student recipient', async () => {
    const original=user;
    try {
      for(const account of [
        {id:4,role:'counsellor',access_profile:'trainer',expected:200},
        {id:5,role:'counsellor',access_profile:'trainer',expected:404},
        {id:2,role:'student',access_profile:'student',expected:200},
        {id:3,role:'student',access_profile:'student',expected:404},
        {id:1,role:'admin',access_profile:'administrator',expected:403},
      ]) {
        user={...original,...account};
        const response=await fetch(base+'/api/learning/message-files/example',{headers:{cookie:'crm_session=test-session'}});
        assert.equal(response.status,account.expected);
        if(response.ok){assert.equal(response.headers.get('content-type'),'application/octet-stream');assert.equal(await response.text(),'%PDF-1.4\nExample');}
      }
    } finally {user=original;}
  });
  await t.test('message details and seen notifications are scoped to the logged-in user', async () => {
    const originalUser=user,originalAll=db.all;
    try {
      for(const account of [
        {id:4,role:'counsellor',access_profile:'trainer',expected:200},
        {id:5,role:'counsellor',access_profile:'trainer',expected:404},
        {id:2,role:'student',access_profile:'student',expected:200},
        {id:3,role:'student',access_profile:'student',expected:404},
      ]) {
        user={...originalUser,...account};
        assert.equal((await request('/api/learning/messages/message')).status,account.expected);
      }
      db.all=async(sql: string,...params: unknown[])=>{
        if(sql.includes('COUNT(*) OVER()')){assert.deepEqual(params,[user.id,user.id,user.id]);return [{id:'message',total:1,kind:'seen'}];}
        if(sql.includes('SET receipt_seen_at='))return params[1]===4?[{id:'message'}]:[];
        return [];
      };
      user={...originalUser,id:4,role:'counsellor',access_profile:'trainer'};
      assert.equal((await request('/api/learning/notifications')).body.total,1);
      assert.equal((await request('/api/learning/messages/message/acknowledge',{method:'POST',body:{}})).status,200);
      user={...user,id:5};
      assert.equal((await request('/api/learning/messages/message/acknowledge',{method:'POST',body:{sender_id:4}})).status,404);
      user={...user,id:2,role:'student',access_profile:'student'};
      assert.equal((await request('/api/learning/messages/message/acknowledge',{method:'POST',body:{}})).status,404);
    } finally {user=originalUser;db.all=originalAll;}
  });
  await t.test('notification clearing and conversation replies enforce ownership',async()=>{
    const originalUser=user,originalAll=db.all;
    try {
      user={...originalUser,id:2,role:'student',access_profile:'student'};
      db.all=async(sql: string,...params: unknown[])=>{
        if(sql.includes('SET student_notification_read_at=')){
          assert.ok(!sql.includes('SET read_at='));assert.equal(params[1],2);return [{id:'message'}];
        }
        if(sql.includes('INSERT INTO learning_message_replies')){
          assert.equal(params[1],2);assert.equal(params[5],2);assert.equal(params[6],2);return [{id:'reply'}];
        }
        return [];
      };
      assert.equal((await request('/api/learning/notifications/read',{method:'POST',body:{key:'message:message'}})).status,200);
      assert.equal((await request('/api/learning/notifications/read',{method:'POST',body:{key:'invalid'}})).status,400);
      assert.equal((await request('/api/learning/messages/message/replies',{method:'POST',body:{body:'Please explain.'}})).status,201);
      assert.equal((await request('/api/learning/messages/message/replies',{method:'POST',body:{body:' '}})).status,400);
      db.all=async()=>[];
      assert.equal((await request('/api/learning/notifications/read',{method:'POST',body:{key:'message:another'}})).status,404);
      assert.equal((await request('/api/learning/messages/another/replies',{method:'POST',body:{body:'Hello'}})).status,404);
    }finally{user=originalUser;db.all=originalAll;}
  });
  await t.test('administrator cannot access any messaging API or workspace message data',async()=>{
    const original=user;
    user={...original,id:1,role:'admin',access_profile:'administrator'};
    try {
      for(const [path,method] of [
        ['/notifications','GET'],['/notifications/read','POST'],['/messages','GET'],['/messages','POST'],
        ['/messages/example','GET'],['/messages/example/read','POST'],['/messages/example/acknowledge','POST'],
        ['/messages/example/replies','POST'],['/messages/example/notifications/read','POST'],['/message-files/example','GET'],
        ['/MESSAGES/example/','GET'],
      ] as const) assert.equal((await request('/api/learning'+path,{method,...(method==='POST'?{body:{}}:{})})).status,403,path);
      const workspace=await request('/api/workspace');assert.equal(workspace.status,200);assert.deepEqual(workspace.body.learning.messages,[]);
      assert.equal((await request('/api/learning')).status,200);
    }finally{user=original;}
  });
  await t.test('trainer progress endpoint rejects other roles, invalid values, and extra fields',async()=>{
    const original=user;
    try {
      assert.equal((await request('/api/learning/enrolments/1/progress',{method:'PATCH',body:{progress:40}})).status,403);
      user={...original,role:'student',access_profile:'student'};
      assert.equal((await request('/api/learning/enrolments/1/progress',{method:'PATCH',body:{progress:40}})).status,403);
      user={...original,id:4,role:'counsellor',access_profile:'trainer'};
      for(const progress of [-1,101,1.5,'',true,null,'invalid'])assert.equal((await request('/api/learning/enrolments/1/progress',{method:'PATCH',body:{progress}})).status,400);
      assert.equal((await request('/api/learning/enrolments/1/progress',{method:'PATCH',body:{progress:40,total_fee:10}})).status,400);
    }finally{user=original;}
  });
  await t.test('counsellors can record payments but cannot change the course catalogue', async () => {
    const previous = user;
    try {
      user = { ...user, role: 'counsellor', access_profile: 'counsellor' };
      const workspace = (await request('/api/workspace')).body;
      assert.ok(workspace.access.modules.includes('catalogue'));
      assert.ok(workspace.access.modules.includes('fees'));
      assert.equal((await request('/api/payments', { method: 'POST', body: {} })).status, 400);
      assert.equal((await request('/api/courses', { method: 'POST', body: {} })).status, 403);
      user = { ...user, access_profile: 'marketing' };
      assert.equal((await request('/api/payments', { method: 'POST', body: {} })).status, 403);
    } finally { user = previous; }
  });
  await t.test('course tracking writes require the assigned trainer and valid completion', async () => {
    const previous=user;
    try {
      for(const [role,profile] of [['admin','administrator'],['counsellor','counsellor'],['student','student'],['admin','placement'],['admin','sales_manager']] as const) {
        user={...previous,role:role!,access_profile:profile!};
        assert.equal((await request('/api/enrolments/1',{method:'PATCH',body:{progress:60}})).status,403,profile);
      }
      user={...previous,id:5,role:'counsellor',access_profile:'trainer'};
      assert.equal((await request('/api/enrolments/1',{method:'PATCH',body:{progress:60}})).status,404);
      user={...user,id:4};
      const workspace=(await request('/api/workspace')).body;
      assert.ok(workspace.access.modules.includes('course_tracking'));
      assert.ok(workspace.access.write.includes('course_tracking'));
      for(const body of [{progress:101},{progress:-1},{progress:1.5},{progress:null},{progress:true},{progress:''},{progress:' '},{progress:60,placement:'Placed'}])
        assert.equal((await request('/api/enrolments/1',{method:'PATCH',body})).status,400);
    } finally {user=previous;}
  });
  await t.test('student permissions remain enforced across modules', async () => {
    user = { ...user, role: 'student', access_profile: 'student' };
    for (const path of ['/api/crm/workspace', '/api/audit']) assert.equal((await request(path)).status, 403, path);
    assert.equal((await request('/api/users', { method: 'POST', body: {} })).status, 403);
    assert.equal((await request('/api/learning')).status, 200);
  });
  await t.test('unknown API paths return the existing JSON error', async () => {
    assert.equal((await request('/api/unknown')).status, 404);
  });
});
