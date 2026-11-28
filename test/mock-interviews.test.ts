import assert from 'node:assert/strict';
import { after, mock, test } from 'node:test';
import { PrismaClient } from '@prisma/client';
process.env.DATABASE_URL ||= 'postgresql://unused:unused@127.0.0.1:1/unused';
let inTransaction = false;
mock.method(PrismaClient.prototype, '$transaction', async (callback: (client: unknown) => Promise<unknown>) => {
  inTransaction = true;
  try { return await callback({}); } finally { inTransaction = false; }
});
const { db } = await import('../src/database/db.js');
const { scheduleInterview, interviewTimes, saveOutcome } = await import('../src/modules/placements/mock-interviews.service.js');
const { GmailDeliveryError } = await import('../src/modules/recorded-demos/recorded-demos.mailer.js');
const officer = { id: 1, role: 'admin', access_profile: 'placement' };
const body = { interviewer_id: 4, request_key: '11111111-1111-4111-8111-111111111111', interview_date: '2099-12-01', start_time: '17:00', end_time: '17:30', meeting_url: 'https://meet.google.com/abc-defg-hij', instructions: 'Revise Python' };
let duplicate = false, overlap = false, active = true, placed = false;
let outcomeRow = { id: 11, status: 'Scheduled', interviewer_id: 4, starts_at: '2020-01-01T10:00:00Z', ends_at: '2020-01-01T10:30:00Z' };
const writes: Array<{ sql: string; values: unknown[] }> = [];
mock.method(db, 'get', async (sql: string) => {
  if (sql.startsWith('SELECT * FROM placement_mock_interviews')) return { ...outcomeRow };
  if (sql.includes('FROM users WHERE id=')) return { id: 4, name: 'Kalai', access_profile: 'trainer' };
  if (sql.includes('FROM enrolments e JOIN courses')) return { id: 7, student_id: 80, trainer_id: 4, student_active: 1, enrolment_status: active ? 'Active' : 'Transferred', placement: placed ? 'Placed' : 'Training', student: 'Swathi', course: 'Python', email: 's@example.test' };
  if (sql.includes('WHERE request_key=')) return duplicate ? { id: 11, enrolment_id: 7, created_by: 1, email_status: 'Sent' } : undefined;
  if (sql.includes('FROM placement_profiles WHERE')) return { id: 9, readiness: 'Awaiting review', training_confirmed_at: '2026-11-20' };
  if (sql.includes('i.interviewer_id=')) return overlap ? { id: 8 } : undefined;
  return undefined;
});
mock.method(db, 'execute', async (sql: string, ...values: unknown[]) => { writes.push({ sql, values }); return { changes: 1, id: 11 }; });
after(async () => { mock.restoreAll(); await db.disconnect(); });
function reset() { outcomeRow = { id: 11, status: 'Scheduled', interviewer_id: 4, starts_at: '2020-01-01T10:00:00Z', ends_at: '2020-01-01T10:30:00Z' }; duplicate = false; overlap = false; active = true; placed = false; writes.length = 0; }
const input = (change = {}) => ({ user: officer, params: { id: '7' }, body: { ...body, ...change } });
test('mock interview times use IST and reject past, invalid or reversed times', () => {
  assert.equal(interviewTimes(body).start, '2099-12-01T11:30:00.000Z');
  for (const change of [{ interview_date: '2020-01-01' }, { start_time: '25:00' }, { end_time: '16:00' }, { interview_date: '2099-02-30' }]) assert.throws(() => interviewTimes({ ...body, ...change }));
});
test('schedule persists CRM notifications before Gmail and duplicate requests do not send twice', async () => {
  reset(); let emails = 0;
  const deliver = async () => { assert.equal(inTransaction, false); emails++; return { sent: true, messageId: 'gmail-id' }; };
  const result = await scheduleInterview(input(), deliver);
  assert.equal(result.email_status, 'Sent');
  assert.equal(writes.filter(write => write.sql.startsWith('INSERT INTO placement_notifications')).length, 2);
  assert.ok(writes.some(write => write.sql.includes('UPDATE placement_mock_interviews') && write.values.includes('gmail-id')));
  duplicate = true;
  await scheduleInterview(input(), deliver);
  assert.equal(emails, 1);
});
test('unauthorised users, conflicts, transferred enrolments and provider home pages are rejected', async () => {
  reset();
  const deliver = async () => { assert.fail('Must not send email'); };
  await assert.rejects(() => scheduleInterview({ ...input(), user: { id: 80, role: 'student' } }, deliver), /Only placement/);
  await assert.rejects(() => scheduleInterview(input({ meeting_url: 'https://zoom.com/' }), deliver), /joining link/);
  overlap = true;
  await assert.rejects(() => scheduleInterview(input(), deliver), /already has/);
  overlap = false; active = false;
  await assert.rejects(() => scheduleInterview(input(), deliver), /active student/);
  assert.equal(writes.length, 0);
});
test('email errors preserve scheduled interviews and ambiguous sends are never retried', async () => {
  for (const uncertain of [false, true]) {
    reset(); let calls = 0;
    const result = await scheduleInterview(input(), async () => { calls++; throw new GmailDeliveryError('Safe delivery error', uncertain); });
    assert.equal(result.email_status, uncertain ? 'Unconfirmed' : 'Failed');
    assert.equal(calls, 1);
    assert.ok(writes.some(write => write.sql.startsWith('INSERT INTO placement_mock_interviews')));
    assert.ok(writes.some(write => write.sql.startsWith('INSERT INTO placement_notifications')));
  }
});

const outcomeInput = (body = {}, user = officer) => ({ user, params: { id: '7', interviewId: '11' }, body: { status: 'Completed', result: 'Needs practice', feedback: 'Practise SQL joins', ...body } });
test('interview completion saves feedback, confirmer and timestamp, not placement approval', async () => {
  reset();
  await saveOutcome(outcomeInput());
  assert.ok(writes.some(write => write.sql.includes('UPDATE placement_mock_interviews SET status=') && write.values.includes('Needs practice') && write.values.includes(1)));
  assert.ok(writes.some(write => write.sql.includes('completed_at=CASE')));
  assert.equal(writes.some(write => write.values.includes('Ready for placement')), false);
  assert.ok(writes.some(write => write.sql.startsWith('INSERT INTO placement_notifications') && write.values[0] === 80));
});
test('outcomes reject students, other trainers, future completions and duplicate transitions', async () => {
  reset();
  await assert.rejects(() => saveOutcome(outcomeInput({}, { id: 80, role: 'student', access_profile: 'student' })), /Only placement/);
  await assert.rejects(() => saveOutcome(outcomeInput({}, { id: 5, role: 'counsellor', access_profile: 'trainer' })), /not found/);
  outcomeRow.starts_at = '2099-12-01T10:00:00Z'; outcomeRow.ends_at = '2099-12-01T10:30:00Z';
  await assert.rejects(() => saveOutcome(outcomeInput()), /before its scheduled start/);
  await assert.rejects(() => saveOutcome(outcomeInput({ status: 'No-show' })), /after the scheduled end/);
  outcomeRow.status = 'Completed';
  await assert.rejects(() => saveOutcome(outcomeInput()), /already been updated/);
  assert.equal(writes.length, 0);
});
test('cancellation and no-show save reasons without a passed result; assigned interviewer can complete', async () => {
  for (const status of ['Cancelled', 'No-show']) {
    reset(); await saveOutcome(outcomeInput({ status }));
    const update = writes.find(write => write.sql.includes('UPDATE placement_mock_interviews SET status='));
    assert.equal(update?.values[1], null);
  }
  reset();
  await saveOutcome(outcomeInput({}, { id: 4, role: 'counsellor', access_profile: 'trainer' }));
  await assert.rejects(() => saveOutcome(outcomeInput({ feedback: '' })), /feedback or a reason/);
});

test('placed enrolments reject mock scheduling and outcome changes without sending or writing', async () => {
  reset(); placed = true;
  await assert.rejects(() => scheduleInterview(input(), async () => { assert.fail('Placed course must not send an invitation'); }), /Placement is complete/);
  await assert.rejects(() => saveOutcome(outcomeInput()), /Placement is complete/);
  assert.equal(writes.length, 0);
});
