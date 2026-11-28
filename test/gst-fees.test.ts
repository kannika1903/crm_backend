import assert from 'node:assert/strict';
import { after, mock, test } from 'node:test';
import { PrismaClient } from '@prisma/client';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ||= 'postgresql://unused:unused@127.0.0.1:1/unused';
mock.method(PrismaClient.prototype, '$transaction', async (callback: (client: unknown) => Promise<unknown>) => callback({}));
const { db } = await import('../src/database/db.js');
const service = await import('../src/modules/courses/courses.service.js');
const enrolments = await import('../src/modules/enrolments/enrolments.repository.js');
const crm = await import('../src/modules/crm/crm.repository.js');
const workspace = await import('../src/modules/workspace/workspace.repository.js');
const writes: Array<{ sql: string; values: unknown[] }> = [];
const reads: string[] = [];
mock.method(db, 'get', async () => ({ id: 1, gst_rate: 18 }));
mock.method(db, 'all', async (sql: string) => { reads.push(sql); return []; });
mock.method(db, 'execute', async (sql: string, ...values: unknown[]) => { writes.push({ sql, values }); return { id: 1, changes: 1 }; });
after(async () => { mock.restoreAll(); await db.disconnect(); });
const input = (extra = {}) => ({ user: { id: 1, role: 'admin', name: 'Admin' }, params: { id: '1' }, body: { name: 'Full Stack Development', category: 'Development', duration: '6 months', fee: 45000, ...extra } });

test('GST-inclusive course saves the final fee unchanged and validates the allowed rate', async () => {
  writes.length = 0;
  await service.createCourse(input());
  assert.deepEqual(writes.find(row => row.sql.startsWith('INSERT INTO courses'))?.values,
    ['Full Stack Development', 'Development', '6 months', 45000, 18]);
  writes.length = 0;
  await assert.rejects(() => service.createCourse(input({ gst_rate: 17 })), /GST/);
  assert.equal(writes.length, 0);
  await service.createCourse(input({ gst_rate: 0 }));
  assert.equal(writes[0]?.values[4], 0);
});

test('catalogue edits never modify the GST snapshot or balances of existing enrolments', async () => {
  writes.length = 0;
  await service.updateCourse(input({ fee: 47000, gst_rate: 0 }));
  assert.deepEqual(writes.find(row => row.sql.startsWith('UPDATE courses'))?.values,
    ['Full Stack Development', 'Development', '6 months', 47000, 0, 1]);
  assert.equal(writes.some(row => /^(UPDATE|DELETE FROM|INSERT INTO) (enrolments|payments)\b/.test(row.sql)), false);
});

test('all admission paths snapshot the selected course GST and receipts read that enrolment rate', async () => {
  writes.length = 0;
  for (const repository of [enrolments, crm]) {
    await repository.insertEnrolment(80, null, 2, 1, 'Weekend', '2026-12-01', 45000);
    const row = writes.at(-1)!;
    assert.match(row.sql, /gst_rate\) VALUES/);
    assert.match(row.sql, /SELECT gst_rate FROM courses WHERE id=\?/);
    assert.equal(row.values.at(-1), 2);
    assert.equal(row.values[6], 45000);
  }
  await workspace.listPayments('admin');
  assert.match(reads.at(-1)!, /e\.gst_rate/);
  assert.match(reads.at(-1)!, /previous\.id<=p\.id/);
});
