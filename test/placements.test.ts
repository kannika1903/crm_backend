import assert from 'node:assert/strict';
import { after, mock, test } from 'node:test';
import { PrismaClient } from '@prisma/client';
process.env.DATABASE_URL ||= 'postgresql://unused:unused@127.0.0.1:1/unused';
mock.method(PrismaClient.prototype, '$transaction', async (callback: (client: unknown) => Promise<unknown>) => callback({}));
const { db } = await import('../src/database/db.js');
const service = await import('../src/modules/placements/placements.service.js');
const admin = { id: 1, role: 'admin', access_profile: 'administrator', name: 'Admin' };
const officer = { ...admin, id: 3, access_profile: 'placement' };
const trainer = { ...admin, id: 4, role: 'counsellor', access_profile: 'trainer' };
const student = { ...admin, id: 80, role: 'student', access_profile: 'student' };
let enrol = { id: 7, student_id: 80, trainer_id: 4, student: 'Swathi', course: 'DevOps', progress: 100, enrolment_status: 'Active', placement: 'Training' };
type Profile = { id: number; revision: number; readiness: string; skills: string; resume_name: string; project_url: string; project_status: string; assessment_result: string; training_confirmed_at: string | null };
let profile: Profile | undefined;
let interviewRows: Array<{ status: string; result?: string; meeting_url?: string }> = [];
const writes: Array<{ sql: string; values: unknown[] }> = [];
const reads: Array<{ sql: string; values: unknown[] }> = [];
mock.method(db, 'get', async (sql: string, ...values: unknown[]) => {
  reads.push({ sql, values });
  if (sql.startsWith('SELECT total_fee')) return { total_fee: 45000, paid: 45000 };
  if (sql.includes('FROM enrolments e JOIN courses c')) return { ...enrol };
  if (sql.startsWith('SELECT resume_name name')) return profile?.resume_name ? { name: profile.resume_name, content: Buffer.from('%PDF-1.4\nResume') } : undefined;
  if (sql.includes('FROM placement_profiles WHERE')) return profile ? { ...profile } : undefined;
  return undefined;
});
mock.method(db, 'all', async (sql: string, ...values: unknown[]) => { reads.push({ sql, values }); return sql.includes('FROM placement_mock_interviews') ? interviewRows : []; });
mock.method(db, 'execute', async (sql: string, ...values: unknown[]) => {
  writes.push({ sql, values });
  if (sql.startsWith('INSERT INTO placement_profiles')) profile = { id: 9, revision: 1, readiness: 'Draft', skills: '', resume_name: '', project_url: '', project_status: 'Not submitted', assessment_result: 'Pending', training_confirmed_at: null };
  return { changes: 1, id: 9 };
});
after(async () => { mock.restoreAll(); await db.disconnect(); });
function reset() {
  enrol = { id: 7, student_id: 80, trainer_id: 4, student: 'Swathi', course: 'DevOps', progress: 100, enrolment_status: 'Active', placement: 'Training' };
  profile = { id: 9, revision: 2, readiness: 'Awaiting review', skills: 'Linux, Docker', resume_name: 'resume.pdf', project_url: 'https://github.com/example/project', project_status: 'Approved', assessment_result: 'Passed', training_confirmed_at: '2026-11-20' };
  writes.length = 0; reads.length = 0; interviewRows = [];
}
const input = (user = student, body = {}) => ({ user, params: { id: '7' }, body: { revision: 2, ...body } });
const studentBody = { skills: 'Linux, Docker', project_url: 'https://github.com/example/project', action: 'submit' };
const reviewBody = { readiness: 'Ready for placement', mock_result: 'Passed', mock_link: 'https://meet.google.com/example', review_notes: 'Resume reviewed. Passed the online mock interview.' };
test('placement profiles, resumes and lists enforce role and ownership scopes', async () => {
  reset();
  await assert.rejects(() => service.getProfile(input({ ...student, id: 81 })), /not found/);
  await assert.rejects(() => service.downloadResume(input({ ...trainer, id: 5 })), /not found/);
  await assert.rejects(() => service.getProfile(input({ ...admin, access_profile: 'finance' })), /not permitted/);
  await service.getProfile(input(officer));
  const file = await service.downloadResume(input(student));
  assert.ok(file);
  assert.equal(file.name, 'resume.pdf');
  await service.listProfiles(student); await service.listProfiles(trainer);
  assert.ok(reads.some(read => read.sql.includes('WHERE e.student_id=?') && read.values[0] === 80));
  assert.ok(reads.some(read => read.sql.includes('WHERE e.trainer_id=?') && read.values[0] === 4));
  assert.equal(reads.some(read => read.sql.includes('SELECT * FROM placement_profiles')), false);
});
test('student submission requires confirmed completion, resume and skills', async () => {
  for (const change of [() => { enrol.progress = 99; }, () => { profile!.training_confirmed_at = null; }, () => { profile!.resume_name = ''; }]) {
    reset(); change(); await assert.rejects(() => service.saveStudent(input(student, studentBody)), /Submit after training/); assert.equal(writes.length, 0);
  }
  reset(); await assert.rejects(() => service.saveStudent(input(student, { ...studentBody, skills: '' })), /Submit after training/);
  await service.saveStudent(input(student, studentBody));
  assert.ok(writes.some(write => write.sql.includes('UPDATE placement_profiles SET skills=')));
  assert.ok(writes.some(write => write.sql.includes('SELECT id,?,? FROM users')));
  assert.ok(reads.some(read => read.sql.includes('FOR UPDATE OF e')));
});
test('drafts accept one private PDF; missing or invalid files and unsafe links are rejected', async () => {
  reset(); profile = undefined;
  const pdf = { name: 'resume.pdf', data: Buffer.from('%PDF-1.4\nResume').toString('base64') };
  await service.saveStudent(input(student, { revision: 0, skills: 'Linux', project_url: '', action: 'draft', resume: [pdf] }));
  assert.ok(writes.some(write => write.sql.includes('resume_content=?') && write.values.some(value => Buffer.isBuffer(value))));
  for (const resume of [[{ ...pdf, name: 'resume.exe' }], [{ name: 'fake.pdf', data: Buffer.from('fake PDF').toString('base64') }], [pdf, pdf]]) {
    reset(); await assert.rejects(() => service.saveStudent(input(student, { ...studentBody, resume }))); assert.equal(writes.length, 0);
  }
  reset(); await assert.rejects(() => service.saveStudent(input(student, { ...studentBody, project_url: 'javascript:alert(1)' })), /HTTPS/);
});
test('trainer confirmation requires assigned trainer, complete progress and passed results', async () => {
  const body = { project_status: 'Approved', assessment_result: 'Passed', assessment_score: 85, training_notes: 'Online deployment project reviewed', confirmed: 'yes' };
  reset();
  await assert.rejects(() => service.saveTraining(input(officer, body)), /assigned trainer/);
  await assert.rejects(() => service.saveTraining(input({ ...trainer, id: 5 }, body)), /not found/);
  enrol.progress = 90;
  await assert.rejects(() => service.saveTraining(input(trainer, body)), /100%/);
  enrol.progress = 100;
  await assert.rejects(() => service.saveTraining(input(trainer, { ...body, project_status: 'Changes required' })), /approved project/);
  await service.saveTraining(input(trainer, body));
  assert.ok(writes.some(write => write.sql.includes('UPDATE placement_profiles SET project_status=')));
  assert.ok(writes.some(write => write.sql.startsWith('INSERT INTO placement_notifications')));
});
test('readiness requires a submitted complete profile and passed mock interview; corrections notify student', async () => {
  reset();
  await assert.rejects(() => service.saveReview(input(trainer, reviewBody)), /Only placement staff/);
  await assert.rejects(() => service.saveReview(input(officer, { ...reviewBody, mock_result: 'Not conducted' })), /Ready requires/);
  interviewRows = [{ status: 'Completed', result: 'Passed' }];
  profile!.readiness = 'Changes required';
  await assert.rejects(() => service.saveReview(input(officer, reviewBody)), /Ready requires/);
  profile!.readiness = 'Awaiting review';
  await service.saveReview(input(officer, reviewBody));
  assert.ok(writes.some(write => write.sql.includes('UPDATE placement_profiles SET readiness=') && write.values.includes('Ready for placement')));
  reset(); await service.saveReview(input(officer, { ...reviewBody, readiness: 'Changes required', review_notes: 'Add project details to resume' }));
  assert.ok(writes.some(write => write.sql.startsWith('INSERT INTO placement_notifications') && write.values[0] === 80 && String(write.values[2]).includes('Add project details')));
});
test('stale revisions, transferred enrolments and changed project links cannot bypass approval', async () => {
  reset(); await assert.rejects(() => service.saveStudent(input(student, { ...studentBody, revision: 1 })), /profile changed/);
  enrol.enrolment_status = 'Transferred';
  await assert.rejects(() => service.saveStudent(input(student, studentBody)), /read only/);
  reset(); await assert.rejects(() => service.saveStudent(input(student, { ...studentBody, project_url: 'https://example.com/new' })), /Save the changed project/);
  assert.equal(writes.length, 0);
  profile!.readiness = 'Ready for placement';
  await service.saveStudent(input(student, { ...studentBody, action: 'draft' }));
  assert.ok(writes.some(write => write.sql.includes('UPDATE placement_profiles SET skills=') && write.values.includes('Draft')));
  assert.ok(writes.some(write => write.sql.includes('Previous readiness approval') || write.values.some(value => String(value).includes('Previous readiness approval'))));
});
test('notification updates are scoped to the signed-in recipient', async () => {
  reset(); await service.readNotification({ user: student, body: { id: 9 } });
  assert.deepEqual(writes[0]?.values, [9, 80]);
  assert.ok(writes[0]?.sql.includes('WHERE id=? AND user_id=?'));
});

test('scheduled interviews use their actual latest outcome and cannot be manually overridden to Passed', async () => {
  reset();
  interviewRows = [{ status: 'Scheduled', meeting_url: 'https://meet.google.com/example' }];
  await assert.rejects(() => service.saveReview(input(officer, reviewBody)), /Ready requires/);
  interviewRows = [{ status: 'Completed', result: 'Needs practice' }];
  await assert.rejects(() => service.saveReview(input(officer, reviewBody)), /Ready requires/);
  assert.equal(writes.length, 0);
  interviewRows = [{ status: 'Completed', result: 'Passed', meeting_url: 'https://meet.google.com/example' }];
  await service.saveReview(input(officer, { ...reviewBody, mock_result: 'Not conducted' }));
  assert.ok(writes.some(write => write.sql.includes('UPDATE placement_profiles SET readiness=') && write.values[1] === 'Passed'));
});

test('placed course preparation is read only while profiles and resumes stay accessible', async () => {
  reset(); enrol.placement = 'Placed';
  await assert.rejects(() => service.saveStudent(input(student, studentBody)), /Placement is complete/);
  await assert.rejects(() => service.saveReview(input(officer, reviewBody)), /Placement is complete/);
  await assert.rejects(() => service.saveTraining(input(trainer, { project_status: 'Approved', assessment_result: 'Passed', assessment_score: 85, training_notes: 'Reviewed', confirmed: 'yes' })), /Placement is complete/);
  assert.equal(writes.length, 0);
  assert.ok((await service.getProfile(input(student))).profile);
  assert.equal((await service.downloadResume(input(student))).name, 'resume.pdf');
  // The lock belongs to the enrolment, not the student's entire account.
  enrol.placement = 'Training';
  interviewRows = [{ status: 'Completed', result: 'Passed' }];
  await service.saveReview(input(officer, reviewBody));
  assert.ok(writes.some(write => write.sql.includes('UPDATE placement_profiles SET readiness=')));
});

test('manual Passed cannot approve readiness without a recorded interview; early reviews remain available', async () => {
  for (const actor of [admin, officer]) {
    reset();
    await assert.rejects(() => service.saveReview(input(actor, reviewBody)), /Ready requires/);
    assert.equal(writes.length, 0);
    await service.saveReview(input(actor, { ...reviewBody, readiness: 'Not ready' }));
    const review = writes.find(write => write.sql.includes('UPDATE placement_profiles SET readiness='));
    assert.equal(review?.values[1], 'Not conducted');
    assert.equal(review?.values[2], '');
  }
});

test('latest scheduled, no-show, cancelled or failed mock blocks approval even after an older pass', async () => {
  for (const latest of [{ status: 'Scheduled' }, { status: 'No-show' }, { status: 'Cancelled' }, { status: 'Completed', result: 'Needs practice' }]) {
    reset(); interviewRows = [latest, { status: 'Completed', result: 'Passed' }];
    await assert.rejects(() => service.saveReview(input(officer, reviewBody)), /Ready requires/);
    assert.equal(writes.length, 0);
  }
});

test('profile summary ignores legacy manual mock results without an interview record', async () => {
  reset();
  Object.assign(profile!, { mock_result: 'Passed', mock_link: 'https://meet.google.com/manual' });
  const result = await service.getProfile(input(officer));
  assert.equal(result.profile.mock_result, 'Not conducted');
  assert.equal(result.profile.mock_link, '');
});
