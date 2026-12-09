import assert from 'node:assert/strict';
import { after, mock, test } from 'node:test';
import { PrismaClient } from '@prisma/client';
process.env.DATABASE_URL ||= 'postgresql://unused:unused@127.0.0.1:1/unused';
mock.method(PrismaClient.prototype, '$transaction', async (callback: (client: unknown) => Promise<unknown>) => callback({}));
const { db } = await import('../src/database/db.js');
const { recordPayment } = await import('../src/modules/payments/payments.service.js');
const { feeClearance } = await import('../src/modules/placements/fee-clearance.js');
let paid = 30000;
let ready = true;
const notices: unknown[][] = [];
mock.method(db, 'get', async (sql: string) => {
    if (sql.startsWith('SELECT total_fee')) return { total_fee: 45000, paid, enrolment_status: 'Active' };
    if (sql.includes('FROM placement_profiles WHERE')) return { readiness: ready ? 'Ready for placement' : 'Draft' };
    if (sql.includes('FROM enrolments e JOIN courses')) return { id: 7, student_id: 80, course: 'Python' };
    if (sql.includes('FROM enrolments WHERE')) return { id: 7, counsellor_id: 2 };
    return undefined;
});
mock.method(db, 'execute', async (sql: string, ...values: unknown[]) => {
    if (sql.startsWith('INSERT INTO payments')) paid += Number(values[1]);
    if (sql.startsWith('INSERT INTO placement_notifications')) notices.push(values);
    return { id: 9, changes: 1 };
});
after(async () => { mock.restoreAll(); await db.disconnect(); });
const pay = (amount: number) => recordPayment({ user: { id: 1, role: 'admin' }, body: { enrolment_id: 7, amount, method: 'UPI', reference: 'TX-1' } });
test('partial payment keeps clearance pending; final payment notifies the ready student once', async () => {
    assert.deepEqual(await feeClearance(7), { balance: 15000, cleared: false });
    await pay(5000);
    assert.equal(notices.length, 0);
    await pay(10000);
    assert.deepEqual(await feeClearance(7), { balance: 0, cleared: true });
    assert.equal(notices.length, 1);
    const notice = notices[0];
    assert.ok(notice);
    assert.equal(notice[0], 80);
    assert.match(String(notice[2]), /Python course fees are fully settled/);
    await assert.rejects(() => pay(1), /exceeds/);
    assert.equal(notices.length, 1);
});
test('settling fees before placement readiness sends no premature eligibility update', async () => {
    paid = 30000; ready = false; notices.length = 0;
    await pay(15000);
    assert.equal(notices.length, 0);
});
