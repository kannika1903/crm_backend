import assert from 'node:assert/strict';
import { after, mock, test } from 'node:test';
import { PrismaClient } from '@prisma/client';
process.env.DATABASE_URL ||= 'postgresql://unused:unused@127.0.0.1:1/unused';
mock.method(PrismaClient.prototype, '$transaction', async (callback: (client: unknown) => Promise<unknown>) => callback({}));
const { db } = await import('../src/database/db.js');
const service = await import('../src/modules/crm/crm.service.js');
const user = { id: 1, role: 'admin', access_profile: 'administrator', name: 'Admin' };
const deal = { id: 7, name: 'Python admission', owner_id: 1, contact_id: 8, account_id: null, amount: 25000, stage: 'Closed won', closing_date: '2026-11-18' };
let enrolled = true;
let lockedStage = 'Closed won';
const writes: Array<{ sql: string; values: unknown[] }> = [];
const reads: string[] = [];
mock.method(db, 'get', async (sql: string) => {
  reads.push(sql);
  if (sql.includes('FROM crm_deals WHERE')) return { ...deal, stage: sql.includes('FOR UPDATE') ? lockedStage : deal.stage };
  if (sql.includes('FROM crm_deal_enrolments WHERE')) return enrolled ? { deal_id: 7 } : undefined;
  if (sql.includes('FROM crm_contacts WHERE')) return { id: 8, name: 'Student', email: 's@example.test', owner_id: 1, account_id: null };
  if (sql.startsWith('SELECT id FROM users')) return { id: 1 };
  if (sql.startsWith('SELECT id FROM courses')) return { id: 1 };
  if (sql.includes('FROM users WHERE email')) return { id: 80, role: 'student', active: 1 };
  return undefined;
});
mock.method(db, 'all', async () => []);
mock.method(db, 'execute', async (sql: string, ...values: unknown[]) => { writes.push({ sql, values }); return { changes: 1, id: 90 }; });
after(async () => { mock.restoreAll(); await db.disconnect(); });
function reset() { enrolled = true; lockedStage = 'Closed won'; writes.length = 0; reads.length = 0; }
test('enrolled deals reject stage changes and general edits for administrators and counsellors', async () => {
  for (const member of [user, { ...user, role: 'counsellor', access_profile: 'counsellor' }]) {
    reset();
    await assert.rejects(() => service.updateDealStage({ user: member, params: { id: '7' }, body: { stage: 'Closed lost' } }), /already has a student enrolment/);
    await assert.rejects(() => service.updateRecord({ user: member, params: { id: '7' }, body: { ...deal, amount: 40000 } }, 'deal'), /already has a student enrolment/);
    assert.equal(writes.length, 0);
    assert.ok(reads.includes('SELECT * FROM crm_deals WHERE id=? FOR UPDATE'));
  }
});
test('unenrolled deals remain editable without modifying enrolments or payments', async () => {
  reset(); enrolled = false;
  await service.updateDealStage({ user, params: { id: '7' }, body: { stage: 'Closed won' } });
  await service.updateRecord({ user, params: { id: '7' }, body: { ...deal, amount: 30000 } }, 'deal');
  assert.equal(writes.filter(write => write.sql.startsWith('UPDATE crm_deals')).length, 2);
  assert.equal(writes.some(write => /^(INSERT INTO|UPDATE) (payments|enrolments)/.test(write.sql)), false);
});
test('enrolment rechecks the locked deal stage before creating student records', async () => {
  reset(); enrolled = false; lockedStage = 'Closed lost';
  await assert.rejects(() => service.enrolDeal({ user, params: { id: '7' }, body: { course_id: 1, batch: 'Weekend', start_date: '2026-11-21', total_fee: 25000 } }), /Only closed-won/);
  assert.equal(writes.length, 0);
});
