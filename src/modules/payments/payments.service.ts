// @ts-nocheck
import { notifyFeeClearance } from '../placements/fee-clearance.js';
import * as placements from '../placements/placements.repository.js';
import * as repository from './payments.repository.js';

import { transaction } from '../../database/db.js';

import { fail, str, integer, choice } from '../../shared/validation.js';

import { recordAudit as audit } from '../audit/audit.service.js';

export async function recordPayment(input) {
    const id = integer(input.body.enrolment_id, 'Enrolment'), amount = integer(input.body.amount, 'Amount');
    const method = choice(input.body.method, ['UPI', 'Bank transfer', 'Card', 'Cash'], 'payment method'), reference = str(input.body.reference, 'Payment reference', 100);
    await transaction(async () => {
        // Serialize payments for this enrolment before reading its balance.
        const owner = await repository.lockEnrolment(id);
        if (!owner || (input.user.role !== 'admin' && owner.counsellor_id !== input.user.id))
            fail(404, 'Enrolment not found.');
        const enrolment = (await repository.findEnrolmentBalance(id));
        if (!enrolment)
            fail(404, 'Enrolment not found.');
        if (enrolment.enrolment_status === 'Transferred') fail(409, 'This enrolment was transferred. Record payments against the new course enrolment.');
        if (amount > enrolment.total_fee - enrolment.paid)
            fail(400, 'Amount exceeds the outstanding balance.');
        const p = (await repository.insertPayment(id, amount, method, reference, input.user.id));
        if (Number(enrolment.total_fee) - Number(enrolment.paid) > 0 && amount === Number(enrolment.total_fee) - Number(enrolment.paid)) {
            const profile = await placements.profile(id);
            if (profile?.readiness === 'Ready for placement') {
                const detail = await placements.enrolment(id);
                if (detail) await notifyFeeClearance(detail.student_id, id, detail.course);
            }
        }
        await audit(input.user, 'Payment recorded', 'payment', Number(p.id));
    });
    return { ok: true };
}
