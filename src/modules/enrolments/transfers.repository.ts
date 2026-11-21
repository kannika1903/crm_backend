import { db } from '../../database/db.js';
export function lockStudent(studentId: number) {
    return db.get("SELECT id FROM users WHERE id=? AND active=1 AND role='student' FOR NO KEY UPDATE", studentId);
}
export function sourceEnrolment(id: number, lock = false) {
    return db.get(`SELECT e.* FROM enrolments e WHERE e.id=?${lock ? ' FOR UPDATE OF e' : ''}`, id);
}
export function creditAvailable(id: number) {
    return db.get(`SELECT COALESCE((SELECT SUM(amount) FROM payments WHERE enrolment_id=?),0)
      +COALESCE((SELECT credit FROM course_transfers WHERE target_enrolment_id=?),0)
      -COALESCE((SELECT credit FROM course_transfers WHERE source_enrolment_id=?),0) available`, id, id, id);
}
export function conflictingEnrolment(studentId: number, courseId: number, batchId: number) {
    return db.get(`SELECT id FROM enrolments WHERE student_id=? AND
      ((course_id=? AND enrolment_status='Active') OR batch_id=?) LIMIT 1`, studentId, courseId, batchId);
}
export function insertTransfer(sourceId: number, targetId: number, credit: number, reason: string, approver: number) {
    return db.execute('INSERT INTO course_transfers (source_enrolment_id,target_enrolment_id,credit,reason,approved_by) VALUES (?,?,?,?,?)', sourceId, targetId, credit, reason, approver);
}
export function retireEnrolment(id: number) {
    return db.execute("UPDATE enrolments SET enrolment_status='Transferred' WHERE id=?", id);
}
export function listTransfers(role: string, userId: number) {
    return db.all(`SELECT t.*,s.student_id,u.name student,sc.name source_course,tc.name target_course,a.name approved_by_name
      FROM course_transfers t JOIN enrolments s ON s.id=t.source_enrolment_id
      JOIN enrolments d ON d.id=t.target_enrolment_id JOIN courses sc ON sc.id=s.course_id
      JOIN courses tc ON tc.id=d.course_id JOIN users u ON u.id=s.student_id JOIN users a ON a.id=t.approved_by
      ${role === 'admin' ? '' : role === 'student' ? 'WHERE s.student_id=?' : 'WHERE s.counsellor_id=? OR d.counsellor_id=?'}
      ORDER BY t.id DESC`, ...(role === 'admin' ? [] : role === 'student' ? [userId] : [userId, userId]));
}
