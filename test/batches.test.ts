import assert from 'node:assert/strict';
import { after, mock, test } from 'node:test';
import { PrismaClient } from '@prisma/client';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ||= 'postgresql://unused:unused@127.0.0.1:1/unused';
// SQL and transaction boundaries are mocked; no PostgreSQL connection is made.
mock.method(PrismaClient.prototype, '$transaction', async (callback: (client: unknown) => Promise<unknown>) => callback({}));
const { db } = await import('../src/database/db.js');
const service = await import('../src/modules/batches/batches.service.js');
const { enrolLead } = await import('../src/modules/enrolments/enrolments.service.js');
const { assignTrainer } = await import('../src/modules/learning/learning.service.js');
const { allowed } = await import('../src/middleware/access.js');
const writes: Array<{ sql: string; values: unknown[] }> = [];
const reads: Array<{ sql: string; values: unknown[] }> = [];
const baseBatch = { id: 10, name: 'Python Weekend', course_id: 1, trainer_id: 4, start_date: '2026-12-05', class_days: 'Saturday, Sunday', start_time: '10:00', end_time: '12:00', capacity: 20, status: 'Active' };
let batch = { ...baseBatch }, members = 0;
let schedules: Array<{ id: number; name: string; class_days: string; start_time: string; end_time: string }> = [];
let enrolment = { id: 90, student_id: 80, course_id: 1, batch_id: null as number | null, trainer_id: 4, active: 1, enrolment_status: 'Active' };
const admin = { id: 1, role: 'admin', access_profile: 'administrator' };
mock.method(db, 'get', async (sql: string, ...values: unknown[]) => {
  reads.push({ sql, values });
  if (sql.includes('FROM batches b WHERE')) return Number(values[0]) === 10 ? batch : undefined;
  if (sql.startsWith('SELECT COUNT(*) count FROM enrolments')) return { count: members };
  if (sql.startsWith('SELECT id FROM users')) return Number(values[0]) === 4 ? { id: 4 } : undefined;
  if (sql === 'SELECT id FROM courses WHERE id=?') return [1, 2].includes(Number(values[0])) ? { id: Number(values[0]) } : undefined;
  if (sql.includes('SELECT e.*,u.active FROM enrolments')) return enrolment;
  if (sql === 'SELECT id,batch_id FROM enrolments WHERE id=?') return enrolment;
  if (sql.includes('FROM leads l')) return { id: 7, name: 'Learner', email: 'learner@example.test', course_id: 1, counsellor_id: 2, status: 'Interested' };
  if (sql === 'SELECT * FROM enrolments WHERE id=?') return enrolment;
  if (sql.includes('FROM enrolments e JOIN users u')) return { label: 'Learner · Python' };
  return undefined;
});
mock.method(db, 'all', async (sql: string, ...values: unknown[]) => {
  reads.push({ sql, values });
  if (sql.includes('SELECT id,name,class_days,start_time,end_time FROM batches')) {
    return schedules.filter(row => row.id !== Number(values[1]) && row.start_time < String(values[2]) && row.end_time > String(values[3]));
  }
  if (sql.includes('FROM batches b JOIN')) return [batch];
  return [];
});
mock.method(db, 'execute', async (sql: string, ...values: unknown[]) => {
  writes.push({ sql, values });
  return { changes: 1, id: sql.startsWith('INSERT INTO batches') ? 10 : sql.startsWith('INSERT INTO users') ? 80 : 90 };
});
after(async () => { mock.restoreAll(); await db.disconnect(); });
const reset = () => { batch = { ...baseBatch }; members = 0; schedules = []; enrolment = { id: 90, student_id: 80, course_id: 1, batch_id: null, trainer_id: 4, active: 1, enrolment_status: 'Active' }; writes.length = 0; reads.length = 0; };
const saveInput = (extra = {}, id?: string) => ({ user: admin, params: id ? { id } : {}, body: { ...baseBatch, ...extra } });

test('trainer scheduling rejects exact, partial and enclosing overlaps on any shared weekday', async () => {
  for (const [start_time, end_time] of [['10:00', '12:00'], ['09:00', '11:00'], ['11:00', '13:00'], ['09:00', '13:00'], ['10:30', '11:00']] as const) {
    reset();
    schedules = [{ id: 11, name: 'Existing Python', class_days: 'Sunday', start_time, end_time }];
    await assert.rejects(() => service.saveBatch(saveInput({ start_date: '2027-01-01' })), /overlapping class.*Existing Python/);
    assert.equal(writes.length, 0);
    const lock = reads.findIndex(read => read.sql.includes('FOR NO KEY UPDATE'));
    const check = reads.findIndex(read => read.sql.includes('SELECT id,name,class_days'));
    assert.ok(lock >= 0 && check > lock);
  }
});

test('trainer scheduling allows adjacent times, different weekdays and the edited batch itself', async () => {
  for (const existing of [
    { class_days: 'Sunday', start_time: '08:00', end_time: '10:00' },
    { class_days: 'Saturday', start_time: '12:00', end_time: '14:00' },
    { class_days: 'Monday', start_time: '10:00', end_time: '12:00' },
  ]) {
    reset(); schedules = [{ id: 11, name: 'Existing class', ...existing }];
    await service.saveBatch(saveInput());
    assert.ok(writes.some(write => write.sql.startsWith('INSERT INTO batches')));
  }
  reset(); schedules = [{ ...baseBatch }];
  await service.saveBatch(saveInput({}, '10'));
  assert.ok(writes.some(write => write.sql.startsWith('UPDATE batches')));
});

test('edits check the selected trainer and completed batches release their timetable', async () => {
  reset(); schedules = [{ id: 11, name: 'Other class', class_days: 'Sunday', start_time: '10:00', end_time: '12:00' }];
  await assert.rejects(() => service.saveBatch(saveInput({}, '10')), /overlapping class/);
  assert.equal(writes.length, 0);
  await service.saveBatch(saveInput({ status: 'Completed' }, '10'));
  assert.ok(writes.some(write => write.sql.startsWith('UPDATE batches')));
  reset();
  await service.saveBatch(saveInput());
  const query = reads.find(read => read.sql.includes('SELECT id,name,class_days'));
  assert.ok(query?.sql.includes("trainer_id=? AND status='Active' AND id<>?"));
  assert.deepEqual(query?.values, [4, 0, '12:00', '10:00']);
});

test('only administrator profiles can write batches; trainer lists and details stay scoped', async () => {
  reset();
  for (const access_profile of ['counsellor', 'trainer', 'finance', 'sales_manager', 'student']) {
    assert.equal(allowed({ role: ['finance', 'sales_manager'].includes(access_profile) ? 'admin' : access_profile === 'student' ? 'student' : 'counsellor', access_profile }, 'batches', true), false);
  }
  assert.equal(allowed(admin, 'batches', true), true);
  await service.workspaceBatches({ id: 4, role: 'counsellor', access_profile: 'trainer' });
  assert.ok(reads.some(read => read.sql.includes('WHERE b.trainer_id=?') && read.values[0] === 4));
  await assert.rejects(() => service.getBatch({ user: { id: 9, role: 'counsellor', access_profile: 'trainer' }, params: { id: '10' } }), /Batch not found/);
  await service.getBatch({ user: { id: 2, role: 'counsellor', access_profile: 'counsellor' }, params: { id: '10' } });
  assert.ok(reads.some(read => read.sql.includes('AND e.counsellor_id=?') && read.values[1] === 2));
});

test('batch creation validates trainer, weekdays, times and capacity before writing', async () => {
  reset();
  for (const body of [{ trainer_id: 99 }, { class_days: 'Saturday, Saturday' }, { class_days: 'Holiday' }, { end_time: '09:00' }, { capacity: 0 }, { capacity: 201 }]) {
    await assert.rejects(() => service.saveBatch(saveInput(body)));
  }
  assert.equal(writes.length, 0);
  await service.saveBatch(saveInput({ class_days: 'sunday, saturday' }));
  assert.equal(writes.find(write => write.sql.startsWith('INSERT INTO batches'))?.values[4], 'Saturday, Sunday');
});

test('batch edits synchronize member schedules and trainers while preserving learning tasks', async () => {
  reset(); members = 2;
  await assert.rejects(() => service.saveBatch(saveInput({ capacity: 1 }, '10')), /lower than/);
  await assert.rejects(() => service.saveBatch(saveInput({ course_id: 2 }, '10')), /cannot change its course/);
  await service.saveBatch(saveInput({ name: 'Python Saturday', class_days: 'Saturday', start_time: '11:00', end_time: '13:00' }, '10'));
  const update = writes.find(write => write.sql.startsWith('UPDATE enrolments SET batch='));
  assert.deepEqual(update?.values, ['Python Saturday', 'Saturday · 11:00–13:00 IST', 4, '2026-12-05', 10]);
  assert.equal(writes.some(write => write.sql.includes('UPDATE learning_tasks')), false);
});

test('admission locks the batch and rejects full, completed and mismatched courses', async () => {
  reset();
  const selected = await service.admissionBatch({ batch_id: '10' }, 1);
  assert.ok(selected);
  assert.equal(selected.id, 10);
  assert.ok(reads.some(read => read.sql.includes('FOR UPDATE OF b')));
  await assert.rejects(() => service.admissionBatch({ batch_id: '10' }, 2), /selected course/);
  members = 20;
  await assert.rejects(() => service.admissionBatch({ batch_id: '10' }, 1), /full/);
  members = 0; batch.status = 'Completed';
  await assert.rejects(() => service.admissionBatch({ batch_id: '10' }, 1), /active batch/);
});

test('new admission applies the selected batch schedule and trainer without manual fields', async () => {
  reset();
  await enrolLead({ user: admin, params: { id: '7' }, body: { course_id: 1, batch_id: 10, total_fee: 25000, password: 'LearnerPassword2026' } });
  assert.deepEqual(writes.find(write => write.sql.startsWith('INSERT INTO enrolments'))?.values,
    [80, 7, 1, 2, 'Python Weekend', '2026-12-05', 25000, 1]);
  assert.deepEqual(writes.find(write => write.sql.startsWith('UPDATE enrolments SET batch_id='))?.values,
    [10, 'Python Weekend', 'Saturday, Sunday · 10:00–12:00 IST', 4, '2026-12-05', 90]);
});

test('moving an existing enrolment preserves financial fields and locks the batch before the enrolment', async () => {
  reset();
  await service.addStudent({ user: admin, params: { id: '10' }, body: { enrolment_id: 90 } });
  const batchLock = reads.findIndex(read => read.sql.includes('FOR UPDATE OF b'));
  const enrolmentLock = reads.findIndex(read => read.sql.includes('FOR UPDATE OF e'));
  assert.ok(batchLock >= 0 && enrolmentLock > batchLock);
  assert.ok(writes.some(write => write.sql.startsWith('UPDATE enrolments SET batch_id=')));
  assert.equal(writes.some(write => write.sql.includes('UPDATE payments') || write.sql.includes('total_fee=')), false);
  enrolment.course_id = 2;
  await assert.rejects(() => service.addStudent({ user: admin, params: { id: '10' }, body: { enrolment_id: 90 } }), /selected course/);
});

test('shared-batch students cannot receive a conflicting individual trainer assignment', async () => {
  reset(); enrolment.batch_id = 10;
  await assert.rejects(() => assignTrainer({ user: admin, params: { id: '90' }, body: { trainer_id: 4 } }), /from Batches/);
  assert.equal(writes.length, 0);
});
