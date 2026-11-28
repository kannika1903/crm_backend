import assert from 'node:assert/strict';
import { after, mock, test } from 'node:test';
import { PrismaClient } from '@prisma/client';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ||= 'postgresql://unused:unused@127.0.0.1:1/unused';
let inTransaction = false;
mock.method(PrismaClient.prototype, '$transaction', async (callback: (client: unknown) => Promise<unknown>) => {
  inTransaction = true;
  try { return await callback({}); } finally { inTransaction = false; }
});
const { db } = await import('../src/database/db.js');
const { assignTrainer } = await import('../src/modules/learning/learning.service.js');
const { saveBatch } = await import('../src/modules/batches/batches.service.js');
const { attachEnrolment } = await import('../src/modules/batches/batches.repository.js');
const admin = { id: 1, role: 'admin', access_profile: 'administrator' };
let enrolment = { id: 7, batch_id: null as number | null, active: 1, enrolment_status: 'Active' };
let activeTrainer = true;
let changed = 1;
let batches: Array<{ id: number; name: string; class_days: string; start_time: string; end_time: string }> = [];
let individuals: Array<{ id: number; student: string; class_days: string; start_time: string; end_time: string }> = [];
const writes: Array<{ sql: string; values: unknown[] }> = [];
const reads: string[] = [];
mock.method(db, 'get', async (sql: string) => {
  reads.push(sql);
  if (sql.startsWith('SELECT id FROM users')) return activeTrainer ? { id: 4 } : undefined;
  if (sql.startsWith('SELECT id FROM courses')) return { id: 1 };
  if (sql.includes('SELECT e.*,u.active')) { assert.equal(inTransaction, true); return { ...enrolment }; }
  return undefined;
});
mock.method(db, 'all', async (sql: string, ...values: unknown[]) => {
  reads.push(sql);
  assert.equal(inTransaction, true);
  if (sql.includes('FROM batches')) return batches.filter(row => row.id !== values[1] && row.start_time < String(values[2]) && row.end_time > String(values[3]));
  if (sql.includes('FROM enrolments e')) return individuals.filter(row => row.id !== values[1] && row.start_time < String(values[2]) && row.end_time > String(values[3]));
  return [];
});
mock.method(db, 'execute', async (sql: string, ...values: unknown[]) => { writes.push({ sql, values }); return { id: 7, changes: changed }; });
after(async () => { mock.restoreAll(); await db.disconnect(); });
const input = (body = {}, user = admin) => ({ user, params: { id: '7' }, body: { trainer_id: 4, class_days: ['Wednesday', 'Monday'], start_time: '09:00', end_time: '11:00', ...body } });
function reset() { enrolment = { id: 7, batch_id: null, active: 1, enrolment_status: 'Active' }; activeTrainer = true; changed = 1; batches = []; individuals = []; writes.length = 0; reads.length = 0; }

test('individual assignment validates a structured schedule and locks the trainer before the enrolment', async () => {
  reset();
  await assignTrainer(input());
  const update = writes.find(row => row.sql.startsWith('UPDATE enrolments'))!;
  assert.deepEqual(update.values, [4, 'Monday, Wednesday · 09:00–11:00 IST', 'Monday, Wednesday', '09:00', '11:00', 7]);
  assert.match(update.sql, /batch_id IS NULL AND enrolment_status='Active'/);
  assert.ok(reads.findIndex(sql => sql.includes('FOR NO KEY UPDATE')) < reads.findIndex(sql => sql.includes('FOR UPDATE OF e')));
  assert.equal(writes.some(row => row.sql.includes('UPDATE learning_tasks')), false);
});

test('inactive students, transferred/cancelled enrolments and a newly assigned batch block stale forms', async () => {
  for (const state of [{ active: 0 }, { enrolment_status: 'Transferred' }, { enrolment_status: 'Cancelled' }, { batch_id: 10 }]) {
    reset(); Object.assign(enrolment, state);
    await assert.rejects(() => assignTrainer(input()), /active student|from Batches/);
    assert.equal(writes.length, 0);
  }
});

test('permissions, inactive trainers and missing or invalid days/times are rejected', async () => {
  reset();
  await assert.rejects(() => assignTrainer(input({}, { ...admin, role: 'counsellor', access_profile: 'trainer' })), /Administrator/);
  activeTrainer = false;
  await assert.rejects(() => assignTrainer(input()), /active trainer/);
  activeTrainer = true;
  for (const body of [{ class_days: [] }, { class_days: ['Monday', 'monday'] }, { class_days: ['Unknown'] }, { start_time: '9 AM' }, { end_time: '09:00' }, { end_time: '08:00' }]) {
    await assert.rejects(() => assignTrainer(input(body)), /class days|Start time|End time|End time must/);
  }
  assert.equal(writes.length, 0);
});

test('overlapping batch or individual classes block assignment but adjacent times and other days are allowed', async () => {
  reset();
  batches = [{ id: 10, name: 'Python morning', class_days: 'Monday', start_time: '10:00', end_time: '12:00' }];
  await assert.rejects(() => assignTrainer(input()), /overlapping class/);
  assert.equal(writes.length, 0);
  await assignTrainer(input({ start_time: '12:00', end_time: '13:00' }));
  reset();
  individuals = [{ id: 8, student: 'Mathi', class_days: 'Wednesday', start_time: '10:00', end_time: '12:00' }];
  await assert.rejects(() => assignTrainer(input()), /overlapping individual/);
  assert.equal(writes.length, 0);
  await assignTrainer(input({ class_days: ['Tuesday'] }));
});

test('the current individual enrolment is excluded while active batches also check individual commitments', async () => {
  reset();
  individuals = [{ id: 7, student: 'Mathi', class_days: 'Monday', start_time: '09:00', end_time: '11:00' }];
  await assignTrainer(input());
  writes.length = 0;
  await assert.rejects(() => saveBatch({ user: admin, params: {}, body: { name: 'New batch', course_id: 1, trainer_id: 4, start_date: '2026-12-01', class_days: 'Monday', start_time: '10:00', end_time: '12:00', capacity: 20, status: 'Active' } }), /overlapping individual/);
  assert.equal(writes.length, 0);
});

test('moving into a batch clears the obsolete individual schedule', async () => {
  reset();
  await attachEnrolment(7, { id: 10, name: 'Python batch', trainer_id: 4, start_date: '2026-12-01' }, 'Monday · 09:00–11:00 IST');
  assert.match(writes[0]!.sql, /class_days='',start_time='',end_time=''/);
  assert.equal(writes.some(row => /learning_tasks|payments/.test(row.sql)), false);
});

test('a failed guarded update reports a stale enrolment without recording a successful assignment', async () => {
  reset(); changed = 0;
  await assert.rejects(() => assignTrainer(input()), /enrolment changed/);
  assert.equal(writes.some(row => row.sql.startsWith('INSERT INTO audit')), false);
});
