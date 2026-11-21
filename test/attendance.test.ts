import assert from 'node:assert/strict';
import { after, mock, test } from 'node:test';
import { PrismaClient } from '@prisma/client';
process.env.DATABASE_URL ||= 'postgresql://unused:unused@127.0.0.1:1/unused';
mock.method(PrismaClient.prototype, '$transaction', async (callback: (client: unknown) => Promise<unknown>) => callback({}));
const { db } = await import('../src/database/db.js');
const service = await import('../src/modules/batches/attendance.service.js');
const { allowed } = await import('../src/middleware/access.js');
const trainer = { id: 4, role: 'counsellor', access_profile: 'trainer', name: 'Trainer' };
let batch = { id: 10, trainer_id: 4, name: 'Python', status: 'Active', start_date: '2020-01-01', start_time: '17:00' };
let enrolment = { id: 90, batch_id: 10, active: 1, start_date: '2020-01-02' };
let previous: Record<string, unknown> | undefined;
const writes: Array<{ sql: string; values: unknown[] }> = [];
const reads: Array<{ sql: string; values: unknown[] }> = [];
mock.method(db, 'get', async (sql: string, ...values: unknown[]) => {
  reads.push({ sql, values });
  if (sql.includes('FROM batches b WHERE')) return batch;
  if (sql.includes('FROM batch_attendance WHERE')) return previous;
  if (sql.includes('FROM enrolments e JOIN users')) return enrolment;
  return undefined;
});
mock.method(db, 'all', async (sql: string, ...values: unknown[]) => { reads.push({ sql, values }); return []; });
mock.method(db, 'execute', async (sql: string, ...values: unknown[]) => { writes.push({ sql, values }); return { changes: 1, id: 99 }; });
after(async () => { mock.restoreAll(); await db.disconnect(); });
const input = (body = {}) => ({ user: trainer, params: { id: '10' }, body: { date: '2020-01-03', entries: [{ enrolment_id: 90, status: 'Present' }], ...body } });
function reset() {
  batch = { id: 10, trainer_id: 4, name: 'Python', status: 'Active', start_date: '2020-01-01', start_time: '17:00' };
  enrolment = { id: 90, batch_id: 10, active: 1, start_date: '2020-01-02' };
  previous = undefined; writes.length = 0; reads.length = 0;
}
test('attendance blocks both loading and saving before class start in IST without database writes', async t => {
  reset();
  t.mock.method(Date, 'now', () => Date.parse('2026-11-18T11:29:59.999Z'));
  await assert.rejects(() => service.getAttendance({ user: trainer, params: { id: '10' }, query: { date: '2026-11-18' } }), /Attendance opens at 17:00 IST on 2026-11-18/);
  await assert.rejects(() => service.saveAttendance(input({ date: '2026-11-18' })), /Attendance opens at 17:00 IST/);
  assert.equal(writes.length, 0);
});

test('attendance opens exactly at class start and remains available for past classes across IST midnight', async t => {
  reset();
  let now = Date.parse('2026-11-18T11:30:00Z');
  t.mock.method(Date, 'now', () => now);
  await service.saveAttendance(input({ date: '2026-11-18' }));
  assert.ok(writes.some(write => write.sql.startsWith('INSERT INTO batch_attendance')));
  now = Date.parse('2026-11-18T18:31:00Z'); // 00:01 IST on 19 November
  assert.equal(service.attendanceToday(), '2026-11-19');
  await service.saveAttendance(input({ date: '2026-11-18' }));
  await assert.rejects(() => service.saveAttendance(input({ date: '2026-11-19' })), /Attendance opens at 17:00 IST/);
});

test('attendance permissions restrict counsellors and trainers from other batches', async () => {
  reset();
  assert.equal(allowed({ role: 'counsellor', access_profile: 'counsellor' }, 'attendance'), false);
  assert.equal(allowed(trainer, 'attendance', true), true);
  assert.equal(allowed({ role: 'admin', access_profile: 'administrator' }, 'attendance', true), true);
  batch.trainer_id = 5;
  await assert.rejects(() => service.saveAttendance(input()), /Batch not found/);
  assert.equal(writes.length, 0);
});
test('attendance validates dates, statuses, duplicate students and membership before writes', async () => {
  reset();
  for (const body of [{ date: '2999-01-01' }, { date: '2019-12-31' }, { date: '2020-01-01' }, { entries: [] }, { entries: [{ enrolment_id: 90, status: 'Late' }] }, { entries: [{ enrolment_id: 90, status: 'Present' }, { enrolment_id: 90, status: 'Absent' }] }]) {
    await assert.rejects(() => service.saveAttendance(input(body)));
  }
  enrolment.batch_id = 11;
  await assert.rejects(() => service.saveAttendance(input()), /enrolled in this batch/);
  batch.status = 'Completed';
  await assert.rejects(() => service.saveAttendance(input()), /active batches/);
  assert.equal(writes.length, 0);
});
test('register writes are serialized and upsert one class record; corrections are audited', async () => {
  reset();
  assert.deepEqual(await service.saveAttendance(input()), { ok: true, updated: 1 });
  assert.ok(reads.some((read) => read.sql.includes('FOR UPDATE OF b')));
  const saved = writes.find((write) => write.sql.startsWith('INSERT INTO batch_attendance'));
  assert.deepEqual(saved?.values, [10, 90, '2020-01-03', 'Present', 4]);
  assert.match(saved?.sql || '', /ON CONFLICT/);
  assert.ok(writes.some((write) => write.sql.includes('INSERT INTO audit')));
  previous = { status: 'Present', batch_id: 10, enrolment_id: 90, class_date: '2020-01-03' };
  writes.length = 0;
  assert.equal((await service.saveAttendance(input())).updated, 0);
  assert.equal(writes.length, 0);
  enrolment.batch_id = 11;
  await service.saveAttendance(input({ entries: [{ enrolment_id: 90, status: 'Leave' }] }));
  assert.ok(writes.some((write) => write.values.includes('Attendance corrected')));
});
test('register preserves historical members and student history is scoped by student ID', async () => {
  reset();
  await service.getAttendance({ user: trainer, params: { id: '10' }, query: { date: '2020-01-03' } });
  assert.ok(reads.some((read) => read.sql.includes('WHERE a.id IS NOT NULL OR')));
  await service.studentAttendance({ id: 80, role: 'student' });
  assert.ok(reads.some((read) => read.sql.includes('WHERE e.student_id=?') && read.values[0] === 80));
  reads.length = 0;
  assert.deepEqual(await service.studentAttendance(trainer), []);
  assert.equal(reads.length, 0);
});
