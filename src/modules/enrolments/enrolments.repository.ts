import { db } from '../../database/db.js';

export function findExistingUser(...values: unknown[]) {
    return db.get('SELECT id,role FROM users WHERE lower(email)=lower(?)', ...values);
}

export function insertStudent(...values: unknown[]) {
    return db.execute("INSERT INTO users (name,email,password,role) VALUES (?,?,?,'student')", ...values);
}

export function insertEnrolment(...values: unknown[]) {
    return db.execute('INSERT INTO enrolments (student_id,lead_id,course_id,counsellor_id,batch,start_date,total_fee,gst_rate) VALUES (?,?,?,?,?,?,?,(SELECT gst_rate FROM courses WHERE id=?))', ...values, values[2]);
}

export function markLeadConverted(...values: unknown[]) {
    return db.execute("UPDATE leads SET status='Converted',follow_up=NULL WHERE id=?", ...values);
}

export function findEnrolment(...values: unknown[]) {
    return db.get('SELECT * FROM enrolments WHERE id=?', ...values);
}

export function updateCourseProgress(...values: unknown[]) {
    return db.execute("UPDATE enrolments SET progress=? WHERE id=? AND trainer_id=? AND enrolment_status='Active'", ...values);
}

export function lockAssignedEnrolment(id: number, trainerId: number) {
    return db.get(`SELECT e.* FROM enrolments e JOIN users s ON s.id=e.student_id
      WHERE e.id=? AND e.trainer_id=? AND e.enrolment_status='Active' AND s.active=1 AND s.role='student' FOR UPDATE OF e`, id, trainerId);
}
