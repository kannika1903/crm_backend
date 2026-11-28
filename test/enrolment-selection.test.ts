import assert from 'node:assert/strict';
import { after, mock, test } from 'node:test';
import { PrismaClient } from '@prisma/client';

// Replace the transaction and SQL boundary: these tests never connect to a database.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ||= 'postgresql://unused:unused@127.0.0.1:1/unused';
mock.method(PrismaClient.prototype, '$transaction', async (callback: (client: unknown) => Promise<unknown>) => callback({}));
const { db } = await import('../src/database/db.js');
const { enrolLead } = await import('../src/modules/enrolments/enrolments.service.js');
const writes: Array<{ sql: string; values: unknown[] }> = [];
const lead = { id: 7, name: 'Test student', email: 'student@example.test', course_id: 1, counsellor_id: 2, status: 'Interested', converted_at: null };
mock.method(db, 'get', async (sql: string, ...values: unknown[]) => {
  if (sql.includes('FROM leads l')) return lead;
  if (sql === 'SELECT id FROM courses WHERE id=?') return [1, 2].includes(Number(values[0])) ? { id: Number(values[0]) } : undefined;
  if (sql === 'SELECT * FROM enrolments WHERE id=?') return { id: 90, student_id: 80, course_id: 2, counsellor_id: 2 };
  if (sql.includes('FROM enrolments e JOIN users u')) return { label: 'Test student · Selected course' };
  return undefined;
});
mock.method(db, 'execute', async (sql: string, ...values: unknown[]) => {
  writes.push({ sql, values });
  return { changes: 1, id: sql.startsWith('INSERT INTO users') ? 80 : 90 };
});
after(async () => {
  mock.restoreAll();
  await db.disconnect();
});
const body = { batch: 'Weekend', start_date: '2026-12-01', total_fee: 25000, password: 'TestStudent@2026' };
const input = (extra: Record<string, unknown> = {}) => ({ user: { id: 1, role: 'admin', access_profile: 'administrator' }, params: { id: '7' }, body: { ...body, ...extra } });

test('direct enrolment persists the selected course and retains its assigned counsellor', async () => {
  writes.length = 0;
  assert.deepEqual(await enrolLead(input({ course_id: '2' })), { id: 90 });
  const saved = writes.find(write => write.sql.startsWith('INSERT INTO enrolments'));
  assert.ok(saved);
  assert.deepEqual(saved.values, [80, 7, 2, 2, 'Weekend', '2026-12-01', 25000, 2]);
  assert.match(saved.sql, /SELECT gst_rate FROM courses WHERE id=\?/);
});

test('legacy requests without a course selection retain the original lead course', async () => {
  writes.length = 0;
  await enrolLead(input());
  const saved = writes.find(write => write.sql.startsWith('INSERT INTO enrolments'));
  assert.ok(saved);
  assert.equal(saved.values[2], 1);
});

test('invalid or nonexistent course choices are rejected before creating any records', async () => {
  for (const course_id of ['', null, 'invalid', 999]) {
    writes.length = 0;
    await assert.rejects(() => enrolLead(input({ course_id })), /Course|course/);
    assert.equal(writes.length, 0);
  }
});
