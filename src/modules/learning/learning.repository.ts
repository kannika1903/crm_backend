import { db } from '../../database/db.js';

export function findTask(...values: unknown[]) {
    return db.get(`SELECT t.*,s.name student,r.name trainer,c.name course,e.batch FROM learning_tasks t JOIN users s ON s.id=t.student_id JOIN users r ON r.id=t.trainer_id JOIN enrolments e ON e.id=t.enrolment_id JOIN courses c ON c.id=e.course_id WHERE t.id=?`, ...values);
}

export function insertEvent(...values: unknown[]) {
    return db.execute('INSERT INTO learning_events (task_id,actor_id,kind) VALUES (?,?,?)', ...values);
}

export function updateTaskStatus(...values: unknown[]) {
    return db.execute('UPDATE learning_tasks SET status=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP::text WHERE id=?', ...values);
}

export function listTasks(scope: any, ...values: unknown[]) {
    return db.all(`SELECT t.*,s.name student,r.name trainer,c.name course,e.batch,(SELECT COUNT(*) FROM learning_submissions x WHERE x.task_id=t.id) submission_count FROM learning_tasks t JOIN users s ON s.id=t.student_id JOIN users r ON r.id=t.trainer_id JOIN enrolments e ON e.id=t.enrolment_id JOIN courses c ON c.id=e.course_id ${scope} ORDER BY t.due_date,t.id DESC`, ...values);
}

export function listEvents(scope: any, ...values: unknown[]) {
    return db.all(`SELECT v.*,u.name actor,t.title,t.student_id,t.trainer_id,s.name student,r.name trainer,c.name course,((v.created_at::timestamptz AT TIME ZONE 'UTC') + INTERVAL '5 hours 30 minutes')::date::text activity_date FROM learning_events v JOIN learning_tasks t ON t.id=v.task_id JOIN users u ON u.id=v.actor_id JOIN users s ON s.id=t.student_id JOIN users r ON r.id=t.trainer_id JOIN enrolments e ON e.id=t.enrolment_id JOIN courses c ON c.id=e.course_id ${scope} ORDER BY v.created_at DESC,v.id DESC`, ...values);
}

export function listRoster(canManage: boolean, ...values: unknown[]) {
    return db.all(`SELECT e.id,e.student_id,e.trainer_id,s.name student,c.name course,e.batch,r.name trainer FROM enrolments e JOIN users s ON s.id=e.student_id JOIN courses c ON c.id=e.course_id LEFT JOIN users r ON r.id=e.trainer_id WHERE s.active=1 ${canManage ? '' : 'AND e.trainer_id=?'} ORDER BY s.name,c.name`, ...values);
}

export function listTrainers(...values: unknown[]) {
    return db.all("SELECT id,name FROM users WHERE active=1 AND access_profile='trainer' ORDER BY name", ...values);
}

export function findEnrolment(...values: unknown[]) {
    return db.get('SELECT id FROM enrolments WHERE id=?', ...values);
}

export function findAssignableTrainer(...values: unknown[]) {
    return db.get("SELECT id FROM users WHERE id=? AND active=1 AND access_profile='trainer' AND role='counsellor'", ...values);
}

export function updateTrainer(...values: unknown[]) {
    return db.execute('UPDATE enrolments SET trainer_id=? WHERE id=?', ...values);
}

export function findStudentEnrolment(...values: unknown[]) {
    return db.get('SELECT e.*,u.active FROM enrolments e JOIN users u ON u.id=e.student_id WHERE e.id=?', ...values);
}

export function findActiveTrainer(...values: unknown[]) {
    return db.get("SELECT id FROM users WHERE id=? AND active=1 AND access_profile='trainer'", ...values);
}

export function insertTask(...values: unknown[]) {
    return db.execute('INSERT INTO learning_tasks (enrolment_id,student_id,trainer_id,title,instructions,assigned_on,due_date,priority) VALUES (?,?,?,?,?,?,?,?)', ...values);
}

export function listSubmissions(...values: unknown[]) {
    return db.all('SELECT x.*,u.name reviewer FROM learning_submissions x LEFT JOIN users u ON u.id=x.reviewer_id WHERE task_id=? ORDER BY version DESC', ...values);
}

export function listSubmissionFiles(...values: unknown[]) {
    return db.all('SELECT id,name,size FROM learning_files WHERE submission_id=?', ...values);
}

export function listTaskEvents(...values: unknown[]) {
    return db.all('SELECT v.*,u.name actor FROM learning_events v JOIN users u ON u.id=v.actor_id WHERE task_id=? ORDER BY v.id DESC', ...values);
}

export function countSubmissions(...values: unknown[]) {
    return db.get('SELECT COUNT(*) n FROM learning_submissions WHERE task_id=?', ...values);
}

export function insertSubmission(...values: unknown[]) {
    return db.execute('INSERT INTO learning_submissions (task_id,version,body,url) VALUES (?,?,?,?)', ...values);
}

export function insertFile(...values: unknown[]) {
    return db.execute('INSERT INTO learning_files (submission_id,name,size,content) VALUES (?,?,?,?)', ...values);
}

export function findPendingSubmission(...values: unknown[]) {
    return db.get('SELECT id FROM learning_submissions WHERE task_id=? AND review_status=? ORDER BY version DESC LIMIT 1', ...values);
}

export function updateSubmissionReview(...values: unknown[]) {
    return db.execute('UPDATE learning_submissions SET review_status=?,feedback=?,score=?,reviewer_id=?,reviewed_at=CURRENT_TIMESTAMP::text WHERE id=?', ...values);
}

export function findFile(...values: unknown[]) {
    return db.get('SELECT f.*,s.task_id FROM learning_files f JOIN learning_submissions s ON s.id=f.submission_id WHERE f.id=?', ...values);
}
