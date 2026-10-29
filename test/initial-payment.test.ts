import assert from 'node:assert/strict';
import { test } from 'node:test';

process.env.DATABASE_URL ||= 'postgresql://unused:unused@127.0.0.1:1/unused';
const { initialPayment } = await import('../src/modules/payments/initial-payment.js');
const counsellor = { id: 2, role: 'counsellor', access_profile: 'counsellor' };
const body = { initial_payment_amount: '5000', initial_payment_method: 'UPI', initial_payment_reference: ' TX-001 ' };

test('initial payment is optional and validates whole-rupee amounts and references', () => {
    assert.equal(initialPayment({}, 25000, counsellor), null);
    assert.equal(initialPayment({ initial_payment_amount: '0' }, 25000, counsellor), null);
    assert.deepEqual(initialPayment(body, 25000, counsellor), { amount: 5000, method: 'UPI', reference: 'TX-001' });
    assert.equal(initialPayment({ ...body, initial_payment_amount: 25000 }, 25000, counsellor)?.amount, 25000);
    for (const invalid of [
        { ...body, initial_payment_amount: -1 },
        { ...body, initial_payment_amount: 1.5 },
        { ...body, initial_payment_amount: 25001 },
        { ...body, initial_payment_reference: '' },
        { ...body, initial_payment_method: 'Unknown' },
    ]) assert.throws(() => initialPayment(invalid, 25000, counsellor));
});

test('enrolment permissions do not grant payment recording to sales managers', () => {
    const manager = { id: 3, role: 'admin', access_profile: 'sales_manager' };
    assert.throws(() => initialPayment(body, 25000, manager), { status: 403 });
    assert.equal(initialPayment({}, 25000, manager), null);
    assert.ok(initialPayment(body, 25000, { id: 1, role: 'admin', access_profile: 'administrator' }));
});
