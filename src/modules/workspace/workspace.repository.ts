import { db } from '../../database/db.js';

export function listLeads(role: any, ...values: unknown[]) {
    return db.all(`SELECT l.*,c.name course,u.name counsellor,x.created_at converted_at,x.contact_id,x.account_id,x.deal_id FROM leads l JOIN courses c ON c.id=l.course_id JOIN users u ON u.id=l.counsellor_id LEFT JOIN crm_conversions x ON x.lead_id=l.id ${role === 'admin' ? '' : 'WHERE l.counsellor_id=?'} ORDER BY l.id DESC`, ...values);
}

export function listEnrolments(role: any, ...values: unknown[]) {
    return db.all(`SELECT e.*,u.name,u.email,c.name course,c.duration,a.name counsellor,tr.name trainer,
    COALESCE((SELECT SUM(amount) FROM payments p WHERE p.enrolment_id=e.id),0) cash_paid,
    COALESCE((SELECT credit FROM course_transfers t WHERE t.target_enrolment_id=e.id),0) transfer_credit,
    COALESCE((SELECT credit FROM course_transfers t WHERE t.source_enrolment_id=e.id),0) transferred_credit,
    COALESCE((SELECT SUM(amount) FROM payments p WHERE p.enrolment_id=e.id),0)
      +COALESCE((SELECT credit FROM course_transfers t WHERE t.target_enrolment_id=e.id),0)
      -COALESCE((SELECT credit FROM course_transfers t WHERE t.source_enrolment_id=e.id),0) paid
    FROM enrolments e JOIN users u ON u.id=e.student_id JOIN courses c ON c.id=e.course_id JOIN users a ON a.id=e.counsellor_id LEFT JOIN users tr ON tr.id=e.trainer_id
    ${role === 'admin' ? '' : role === 'student' ? 'WHERE e.student_id=?' : role === 'trainer' ? 'WHERE e.trainer_id=?' : 'WHERE e.counsellor_id=?'} ORDER BY e.id DESC`, ...values);
}

export function listPayments(role: any, ...values: unknown[]) {
    return db.all(`SELECT p.id,p.enrolment_id,p.amount,p.method,p.reference,p.created_at,u.name,c.name course,
    e.student_id,e.total_fee,e.gst_rate,r.name recorded_by_name,
    COALESCE((SELECT credit FROM course_transfers t WHERE t.target_enrolment_id=e.id),0) transfer_credit,
    (SELECT SUM(previous.amount) FROM payments previous WHERE previous.enrolment_id=p.enrolment_id AND previous.id<=p.id)
      +COALESCE((SELECT credit FROM course_transfers t WHERE t.target_enrolment_id=e.id),0) paid_to_date
    FROM payments p JOIN enrolments e ON e.id=p.enrolment_id JOIN users u ON u.id=e.student_id JOIN courses c ON c.id=e.course_id
    JOIN users r ON r.id=p.recorded_by
    ${role === 'admin' ? '' : role === 'student' ? 'WHERE e.student_id=?' : 'WHERE e.counsellor_id=?'} ORDER BY p.id DESC`, ...values);
}

export function listCourses(...values: unknown[]) {
    return db.all('SELECT * FROM courses', ...values);
}

export function listCounsellors(...values: unknown[]) {
    return db.all("SELECT id,name FROM users WHERE role='counsellor' AND active=1", ...values);
}

export function listUsers(...values: unknown[]) {
    return db.all('SELECT id,name,email,role,active,access_profile FROM users ORDER BY id', ...values);
}

export function listRecentAuditEvents(...values: unknown[]) {
    return db.all('SELECT a.*,a.actor_name name FROM audit a ORDER BY a.created_at DESC,a.id DESC LIMIT 50', ...values);
}
