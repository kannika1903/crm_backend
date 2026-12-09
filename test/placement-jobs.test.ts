import assert from 'node:assert/strict';
import { after, mock, test } from 'node:test';
import { PrismaClient } from '@prisma/client';
process.env.DATABASE_URL ||= 'postgresql://unused:unused@127.0.0.1:1/unused';
mock.method(PrismaClient.prototype, '$transaction', async (callback: (client: unknown) => Promise<unknown>) => callback({}));
const { db } = await import('../src/database/db.js');
const service = await import('../src/modules/placements/placement-jobs.service.js');
const officer = { id: 1, role: 'admin', access_profile: 'placement' };
const student = { id: 80, role: 'student', access_profile: 'student' };
let job = { id: 3, company: 'ABC', title: 'Python developer', status: 'Open', deadline: '2099-12-01', revision: 1 };
let application = { id: 9, status: 'Applied', student_id: 80, enrolment_id: 7, revision: 1, created_at: '2026-01-01T00:00:00Z' };
let paid = 45000;
let readiness = 'Ready for placement', duplicate = false, active = true, mockResult = 'Passed', placed = false;
const writes: Array<{ sql: string; values: unknown[] }> = [];
const reads: Array<{ sql: string; values: unknown[] }> = [];
mock.method(db, 'get', async (sql: string, ...values: unknown[]) => {
  reads.push({ sql, values });
  if (sql.startsWith('SELECT total_fee')) return { total_fee: 45000, paid };
  if (sql.startsWith('SELECT * FROM placement_jobs')) return { ...job };
  if (sql.startsWith('SELECT * FROM placement_applications')) return { ...application };
  if (sql.includes('FROM enrolments e JOIN courses')) return { id: 7, student_id: 80, student: 'Swathi', progress: 100, student_active: 1, enrolment_status: active ? 'Active' : 'Transferred', placement: placed ? 'Placed' : 'Training' };
  if (sql.includes('FROM placement_profiles WHERE')) return { id: 6, readiness, resume_name: 'resume.pdf', skills: 'Python', training_confirmed_at: '2026-01-01', project_status: 'Approved', assessment_result: 'Passed', mock_result: 'Passed' };
  if (sql.startsWith('SELECT id FROM placement_applications')) return duplicate ? { id: 9 } : undefined;
  if (sql.includes('FROM placement_applications a')) return values[1] && values[1] !== 80 ? undefined : { ...application };
  return undefined;
});
mock.method(db, 'all', async (sql: string, ...values: unknown[]) => { reads.push({ sql, values }); return sql.includes('FROM placement_mock_interviews') ? [{ status: 'Completed', result: mockResult }] : []; });
mock.method(db, 'execute', async (sql: string, ...values: unknown[]) => { writes.push({ sql, values }); return { changes: 1, id: 9 }; });
after(async () => { mock.restoreAll(); await db.disconnect(); });
function reset() {
  job = { id: 3, company: 'ABC', title: 'Python developer', status: 'Open', deadline: '2099-12-01', revision: 1 };
  application = { id: 9, status: 'Applied', student_id: 80, enrolment_id: 7, revision: 1, created_at: '2026-01-01T00:00:00Z' };
  paid = 45000; readiness = 'Ready for placement'; duplicate = false; active = true; mockResult = 'Passed'; placed = false; writes.length = 0; reads.length = 0;
}
const input = (body = {}) => ({ user: officer, body: { job_id: 3, enrolment_id: 7, consent: 'yes', consent_notes: 'Student agreed by phone', notes: 'Resume submitted with permission', ...body } });
test('jobs and application changes are staff-only; student reads are scoped to their own records', async () => {
  reset();
  assert.throws(() => service.listJobs(student), /Only placement/);
  assert.throws(() => service.candidates({ id: 4, role: 'counsellor', access_profile: 'trainer' }), /Only placement/);
  await assert.rejects(() => service.createApplication({ ...input(), user: student }), /Only placement/);
  await service.listApplications(student);
  assert.ok(reads.some(read => read.sql.includes('WHERE a.student_id=?') && read.values[0] === 80));
  await assert.rejects(() => service.applicationHistory({ user: { ...student, id: 81 }, params: { applicationId: '9' } }), /not found/);
});
test('closed jobs, expired deadlines, missing agreement, stale readiness and duplicate applications cannot be submitted', async () => {
  reset();
  await assert.rejects(() => service.createApplication(input({ consent: 'no' })), /student agreed/);
  job.status = 'Closed'; await assert.rejects(() => service.createApplication(input()), /closed/);
  job.status = 'Open'; job.deadline = '2020-01-01'; await assert.rejects(() => service.createApplication(input()), /deadline/);
  job.deadline = '2099-12-01'; readiness = 'Not ready'; await assert.rejects(() => service.createApplication(input()), /approved placement/);
  paid = 45000; readiness = 'Ready for placement'; mockResult = 'Needs practice'; await assert.rejects(() => service.createApplication(input()), /approved placement/);
  mockResult = 'Passed'; duplicate = true; await assert.rejects(() => service.createApplication(input()), /already has/);
  assert.equal(writes.length, 0);
});
test('applications retain agreement and create an initial history event and student notification', async () => {
  reset(); await service.createApplication(input());
  assert.ok(writes.some(write => write.sql.startsWith('INSERT INTO placement_applications') && write.values.includes('Student agreed by phone')));
  assert.ok(writes.some(write => write.sql.startsWith('INSERT INTO placement_application_events') && write.values[1] === 'Applied'));
  assert.ok(writes.some(write => write.sql.startsWith('INSERT INTO placement_notifications') && write.values[0] === 80));
});
test('status changes enforce order and revisions; an offer never marks a student Placed', async () => {
  reset(); const params = { applicationId: '9' };
  await assert.rejects(() => service.updateApplication({ user: officer, params, body: { status: 'Joined', notes: 'Joined', revision: 1, joined_on: '2026-01-02', joining_confirmed: 'yes' } }), /transition/);
  await assert.rejects(() => service.updateApplication({ user: officer, params, body: { status: 'Shortlisted', notes: 'Screened', revision: 2 } }), /changed/);
  application.status = 'Interview scheduled';
  await service.updateApplication({ user: officer, params, body: { status: 'Offered', notes: 'Offer received', revision: 1 } });
  assert.equal(writes.some(write => write.sql.includes("placement='Placed'")), false);
});
test('only confirmed joining marks the specific enrolment Placed and final statuses are protected', async () => {
  reset(); application.status = 'Offered'; const params = { applicationId: '9' };
  const body = { status: 'Joined', notes: 'Student and employer confirmed joining', revision: 1, joined_on: '2026-01-02', joining_confirmed: 'yes' };
  await assert.rejects(() => service.updateApplication({ user: officer, params, body: { ...body, joining_confirmed: 'no' } }), /actually joined/);
  await assert.rejects(() => service.updateApplication({ user: officer, params, body: { ...body, joined_on: '2099-01-01' } }), /actually joined/);
  await service.updateApplication({ user: officer, params, body });
  assert.ok(writes.some(write => write.sql.includes("placement='Placed'") && write.values[0] === 7));
  application.status = 'Joined';
  await assert.rejects(() => service.updateApplication({ user: officer, params, body: { ...body, status: 'Withdrawn' } }), /transition/);
});
test('job edits preserve company and role once applications exist', async () => {
  reset(); duplicate = true;
  await assert.rejects(() => service.saveJob({ user: officer, params: { jobId: '3' }, body: { company: 'Different company', title: job.title, skills: 'Python', location: 'Chennai', work_mode: 'Hybrid', deadline: '2099-12-01', revision: 1 } }), /keep its company and role/);
});

test('placed enrolments are excluded from candidates and cannot start another application', async () => {
  reset(); placed = true;
  await service.candidates(officer);
  assert.ok(reads.some(read => read.sql.includes("e.placement<>'Placed'")));
  await assert.rejects(() => service.createApplication(input()), /Placement is complete/);
  assert.equal(writes.length, 0);
});

 test('outstanding course fees block company applications and interviews, but permit rejection updates', async () => {
  reset(); paid = 30000;
  await assert.rejects(() => service.createApplication(input()), /15,000/);
  assert.equal(writes.length, 0);
  application.status = 'Shortlisted';
  await assert.rejects(() => service.updateApplication({user:officer,params:{applicationId:'9'},body:{status:'Interview scheduled',notes:'Interview arranged',revision:1}}), /Full payment/);
  assert.equal(writes.length, 0);
  await service.updateApplication({user:officer,params:{applicationId:'9'},body:{status:'Rejected',notes:'Employer declined',revision:1}});
  reset();
  await service.createApplication(input());
 });
