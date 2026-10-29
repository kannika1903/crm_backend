import { allowed } from '../../middleware/access.js';
import { fail, integer, choice, str } from '../../shared/validation.js';
import { insertPayment } from './payments.repository.js';
import { recordAudit } from '../audit/audit.service.js';

type Actor = Parameters<typeof allowed>[0] & { id: number };
type InitialPayment = { amount: number; method: string; reference: string };

export function initialPayment(body: Record<string, unknown>, fee: number, user: Actor): InitialPayment | null {
    const value = body.initial_payment_amount;
    const amount = integer(value === undefined || value === '' ? 0 : value, 'Initial payment', 0);
    if (!amount) return null;
    if (!allowed(user, 'fees', true)) fail(403, 'Your access profile cannot record payments.');
    if (amount > fee) fail(400, 'Initial payment exceeds the agreed course fee.');
    return {
        amount,
        method: choice(body.initial_payment_method, ['UPI', 'Bank transfer', 'Card', 'Cash'], 'payment method'),
        reference: str(body.initial_payment_reference, 'Payment reference', 100),
    };
}

// Call within the enrolment transaction so a failed payment rolls back admission.
export async function saveInitialPayment(enrolmentId: number, payment: InitialPayment | null, user: Actor) {
    if (!payment) return;
    const result = await insertPayment(enrolmentId, payment.amount, payment.method, payment.reference, user.id);
    await recordAudit(user, 'Payment recorded', 'payment', Number(result.id));
}
