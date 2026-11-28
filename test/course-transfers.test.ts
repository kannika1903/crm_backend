import assert from 'node:assert/strict';
import { after, mock, test } from 'node:test';
import { PrismaClient } from '@prisma/client';
process.env.DATABASE_URL ||= 'postgresql://unused:unused@127.0.0.1:1/unused';
mock.method(PrismaClient.prototype, '$transaction', async (callback: (client: unknown) => Promise<unknown>) => callback({}));
const { db } = await import('../src/database/db.js');
const { transferCourse } = await import('../src/modules/enrolments/transfers.service.js');
const { recordPayment } = await import('../src/modules/payments/payments.service.js');
const { listTransfers } = await import('../src/modules/enrolments/transfers.repository.js');
const admin = { id: 1, role: 'admin', access_profile: 'administrator', name: 'Admin' };
let source = { id: 7, student_id: 80, course_id: 1, counsellor_id: 2, enrolment_status: 'Active' };
let batch = { id: 10, course_id: 2, trainer_id: 4, status: 'Active', capacity: 20, name: 'DevOps weekend', start_date: '2026-12-01', class_days: 'Saturday', start_time: '10:00', end_time: '12:00' };
let available = 10000, count = 0, duplicate = false, active = true;
const writes: Array<{ sql: string; values: unknown[] }> = [];
const reads: Array<{ sql: string; values: unknown[] }> = [];
mock.method(db, 'get', async (sql: string, ...values: unknown[]) => {
  reads.push({ sql, values });
  if (sql === 'SELECT id FROM courses WHERE id=?') return { id: Number(values[0]) };
  if (sql.includes('FROM batches b WHERE')) return batch;
  if (sql.startsWith('SELECT id FROM users WHERE id=? AND active=1 AND role=\'counsellor\'')) return { id: 4 };
  if (sql.includes('FROM users WHERE id=') && sql.includes("role='student'")) return active ? { id: 80 } : undefined;
  if (sql.startsWith('SELECT COUNT(*) count')) return { count };
  if (sql.startsWith('SELECT e.* FROM enrolments e')) return { ...source };
  if (sql.startsWith('SELECT id FROM enrolments WHERE student_id')) return duplicate ? { id: 88 } : undefined;
  if (sql.endsWith('available')) return { available };
  if (sql.startsWith('SELECT id,counsellor_id')) return { id: 7, counsellor_id: 2 };
  if (sql.startsWith('SELECT total_fee')) return { total_fee: 25000, paid: 10000, enrolment_status: source.enrolment_status };
  return undefined;
});
mock.method(db, 'all', async (sql: string, ...values: unknown[]) => { reads.push({ sql, values }); return []; });
mock.method(db, 'execute', async (sql: string, ...values: unknown[]) => {
  writes.push({ sql, values });
  if (sql.startsWith('UPDATE enrolments SET enrolment_status')) source.enrolment_status = 'Transferred';
  return { changes: 1, id: 90 };
});
after(async () => { mock.restoreAll(); await db.disconnect(); });
const input = (body = {}, user = admin) => ({ user, params: { id: '7' }, body: { course_id: 2, batch_id: 10, total_fee: 25000, credit: 10000, reason: 'Student requested DevOps instead of Python', ...body } });
function reset() {
  source = { id: 7, student_id: 80, course_id: 1, counsellor_id: 2, enrolment_status: 'Active' };
  batch = { id: 10, course_id: 2, trainer_id: 4, status: 'Active', capacity: 20, name: 'DevOps weekend', start_date: '2026-12-01', class_days: 'Saturday', start_time: '10:00', end_time: '12:00' };
  available = 10000; count = 0; duplicate = false; active = true; writes.length = 0; reads.length = 0;
}
test('only an administrator can approve course transfers', async () => {
  reset();
  for (const member of [{ role: 'counsellor', access_profile: 'counsellor' }, { role: 'admin', access_profile: 'finance' }, { role: 'admin', access_profile: 'sales_manager' }, { role: 'student', access_profile: 'student' }]) {
    await assert.rejects(() => transferCourse(input({}, { ...admin, ...member })), /Only an administrator/);
  }
  assert.equal(reads.length, 0); assert.equal(writes.length, 0);
});
test('transfer preserves the account and records credit without creating or editing cash payments', async () => {
  reset();
  assert.deepEqual(await transferCourse(input()), { id: 90, transfer_id: 90 });
  const inserted = writes.find(write => write.sql.startsWith('INSERT INTO enrolments'));
  assert.deepEqual(inserted?.values, [80, null, 2, 2, 'DevOps weekend', '2026-12-01', 25000, 2]);
  const credit = writes.find(write => write.sql.startsWith('INSERT INTO course_transfers'));
  assert.deepEqual(credit?.values, [7, 90, 10000, 'Student requested DevOps instead of Python', 1]);
  assert.equal(source.enrolment_status, 'Transferred');
  assert.equal(writes.some(write => /^(INSERT INTO|UPDATE|DELETE FROM) (payments|users|batch_attendance)\b/.test(write.sql)), false);
  const lock = reads.findIndex(read => read.sql.includes('FOR UPDATE OF e'));
  assert.ok(lock > reads.findIndex(read => read.sql.includes('FOR UPDATE OF b')));
  await assert.rejects(() => transferCourse(input()), /Only active enrolments/);
});
test('credit is capped by available funds and the new fee, and invalid requests never write', async () => {
  for (const body of [{ credit: 10001 }, { total_fee: 9000 }, { credit: -1 }, { credit: 1.5 }, { reason: '' }]) {
    reset(); await assert.rejects(() => transferCourse(input(body))); assert.equal(writes.length, 0);
  }
  reset(); available = 15000; // Includes prior transfer credit plus new cash, with no duplication.
  await transferCourse(input({ credit: 12000 }));
  assert.equal(writes.find(write => write.sql.startsWith('INSERT INTO course_transfers'))?.values[2], 12000);
});
test('partial or zero credit is explicit and source course cannot be transferred again', async () => {
  for (const credit of [0, 6000]) {
    reset(); await transferCourse(input({ credit }));
    assert.equal(writes.find(write => write.sql.startsWith('INSERT INTO course_transfers'))?.values[2], credit);
    const countBefore = writes.length;
    await assert.rejects(() => transferCourse(input()), /Only active enrolments/);
    assert.equal(writes.length, countBefore);
  }
});
test('full batches, wrong courses, inactive accounts and duplicate enrolments cannot transfer', async () => {
  for (const change of [() => { count = 20; }, () => { batch.course_id = 3; }, () => { active = false; }, () => { duplicate = true; }, () => { batch.status = 'Completed'; }]) {
    reset(); change(); await assert.rejects(() => transferCourse(input())); assert.equal(writes.length, 0);
  }
  reset(); batch.course_id = 1;
  await assert.rejects(() => transferCourse(input({ course_id: 1 })), /different course/);
});
test('old enrolment payments are blocked; incoming credit reduces the new outstanding balance', async () => {
  reset(); source.enrolment_status = 'Transferred';
  const payment = { user: admin, body: { enrolment_id: 7, amount: 1000, method: 'UPI', reference: 'NEW-PAYMENT' } };
  await assert.rejects(() => recordPayment(payment), /was transferred/);
  assert.equal(writes.length, 0);
  source.enrolment_status = 'Active';
  await assert.rejects(() => recordPayment({ ...payment, body: { ...payment.body, amount: 15001 } }), /outstanding balance/);
  await recordPayment({ ...payment, body: { ...payment.body, amount: 15000 } });
  assert.ok(writes.some(write => write.sql.startsWith('INSERT INTO payments')));
});
test('transfer history is scoped to the student or assigned counsellor', async () => {
  reset(); await listTransfers('student', 80); await listTransfers('counsellor', 2);
  assert.ok(reads.some(read => read.sql.includes('WHERE s.student_id=?') && read.values[0] === 80));
  assert.ok(reads.some(read => read.sql.includes('s.counsellor_id=? OR d.counsellor_id=?') && read.values.length === 2));
});
