import { db } from '../../database/db.js';

export function findEnrolmentBalance(...values: unknown[]) {
    return db.get('SELECT total_fee,COALESCE((SELECT SUM(amount) FROM payments WHERE enrolment_id=e.id),0) paid FROM enrolments e WHERE id=?', ...values);
}

export function insertPayment(...values: unknown[]) {
    return db.execute('INSERT INTO payments (enrolment_id,amount,method,reference,recorded_by) VALUES (?,?,?,?,?)', ...values);
}
