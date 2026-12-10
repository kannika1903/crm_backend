import { findEnrolmentBalance } from '../payments/payments.repository.js';
import { db } from '../../database/db.js';
import { fail, HttpError } from '../../shared/validation.js';

// Callers that write must hold the enrolment lock, shared with payment recording.
export async function feeClearance(id: number) {
    const row = await findEnrolmentBalance(id);
    if (!row) throw new HttpError(404, 'Enrolment not found.');
    const balance = Math.max(0, Math.round((Number(row.total_fee) - Number(row.paid)) * 100) / 100);
    return { balance, cleared: balance === 0 };
}

export async function requireFeeClearance(id: number) {
    const fee = await feeClearance(id);
    if (!fee.cleared) fail(409, `Course fee balance ₹${fee.balance.toLocaleString('en-IN')}. Full payment is required before company applications and interviews.`);
}

export async function requireCompletionPayment(id: number) {
    const fee = await feeClearance(id);
    // Trainers need the completion decision, not access to the financial ledger.
    if (!fee.cleared) fail(409, 'Full payment for this course is required before saving 100% progress or confirming training completion. Contact the administrator to verify fee clearance.');
}

export async function notifyFeeClearance(studentId: number, id: number, course: string) {
    const fee = await feeClearance(id);
    const message = fee.cleared
        ? `Your ${course} course fees are fully settled. Company applications also require current placement readiness and suitability for the job.`
        : `You are ready for placement. Your ${course} course has ₹${fee.balance.toLocaleString('en-IN')} outstanding. Please clear the balance before company job applications can proceed. View Fees & payments.`;
    // Read notifications are retained, so opening an update never causes a duplicate.
    await db.execute(`INSERT INTO placement_notifications (user_id,enrolment_id,message)
      SELECT ?,?,? WHERE NOT EXISTS (SELECT 1 FROM placement_notifications WHERE user_id=? AND enrolment_id=? AND message=?)`,
    studentId, id, message, studentId, id, message);
}
