import { db } from '../../database/db.js';

export function findEnrolmentBalance(...values: unknown[]) {
    return db.get(`SELECT total_fee,enrolment_status,COALESCE((SELECT SUM(amount) FROM payments WHERE enrolment_id=e.id),0)
      +COALESCE((SELECT credit FROM course_transfers WHERE target_enrolment_id=e.id),0)
      -COALESCE((SELECT credit FROM course_transfers WHERE source_enrolment_id=e.id),0) paid FROM enrolments e WHERE id=?`, ...values);
}

export function lockEnrolment(id: number) {
    return db.get('SELECT id,counsellor_id FROM enrolments WHERE id=? FOR UPDATE', id);
}

export function insertPayment(...values: unknown[]) {
    return db.execute('INSERT INTO payments (enrolment_id,amount,method,reference,recorded_by) VALUES (?,?,?,?,?)', ...values);
}
