import { db } from '../../database/db.js';

export function listBatches(trainerId?: number) {
    return db.all(`SELECT b.*,c.name course,u.name trainer,
      (SELECT COUNT(*) FROM enrolments e WHERE e.batch_id=b.id AND e.enrolment_status='Active') enrolled_count
      FROM batches b JOIN courses c ON c.id=b.course_id JOIN users u ON u.id=b.trainer_id
      ${trainerId === undefined ? '' : 'WHERE b.trainer_id=?'} ORDER BY b.start_date DESC,b.id DESC`,
    ...(trainerId === undefined ? [] : [trainerId]));
}
export function findBatch(id: number, lock = false) {
    return db.get(`SELECT b.* FROM batches b WHERE b.id=?${lock ? ' FOR UPDATE OF b' : ''}`, id);
}
export function findTrainer(id: number, lock = false) {
    return db.get("SELECT id FROM users WHERE id=? AND active=1 AND role='counsellor' AND access_profile='trainer'" + (lock ? ' FOR NO KEY UPDATE' : ''), id);
}
export function overlappingTrainerBatches(trainerId: number, start: string, end: string, excludedId: number) {
    return db.all(`SELECT id,name,class_days,start_time,end_time FROM batches
      WHERE trainer_id=? AND status='Active' AND id<>? AND start_time<? AND end_time>?
      ORDER BY id`, trainerId, excludedId, end, start);
}
export function countMembers(id: number) {
    return db.get("SELECT COUNT(*) count FROM enrolments WHERE batch_id=? AND enrolment_status='Active'", id);
}
export function insertBatch(values: unknown[]) {
    return db.execute('INSERT INTO batches (name,course_id,trainer_id,start_date,class_days,start_time,end_time,capacity,status) VALUES (?,?,?,?,?,?,?,?,?)', ...values);
}
export function updateBatch(id: number, values: unknown[]) {
    return db.execute('UPDATE batches SET name=?,course_id=?,trainer_id=?,start_date=?,class_days=?,start_time=?,end_time=?,capacity=?,status=? WHERE id=?', ...values, id);
}
export function updateMembers(id: number, name: string, timing: string, trainerId: number, start: string) {
    return db.execute("UPDATE enrolments SET batch=?,batch_timing=?,trainer_id=?,start_date=? WHERE batch_id=? AND enrolment_status='Active'", name, timing, trainerId, start, id);
}
export function listMembers(id: number, counsellorId?: number) {
    return db.all(`SELECT e.id,e.student_id,e.course_id,e.batch_id,e.progress,u.name,u.email
      FROM enrolments e JOIN users u ON u.id=e.student_id WHERE e.batch_id=? AND e.enrolment_status='Active'
      ${counsellorId === undefined ? '' : 'AND e.counsellor_id=?'} ORDER BY u.name,e.id`,
    id, ...(counsellorId === undefined ? [] : [counsellorId]));
}
export function findEnrolment(id: number, lock = false) {
    return db.get(`SELECT e.*,u.active FROM enrolments e JOIN users u ON u.id=e.student_id
      WHERE e.id=?${lock ? ' FOR UPDATE OF e' : ''}`, id);
}
export function attachEnrolment(enrolmentId: number, batch: { id: number; name: string; trainer_id: number; start_date: string }, timing: string) {
    return db.execute("UPDATE enrolments SET batch_id=?,batch=?,batch_timing=?,trainer_id=?,start_date=?,class_days='',start_time='',end_time='' WHERE id=?",
        batch.id, batch.name, timing, batch.trainer_id, batch.start_date, enrolmentId);
}
