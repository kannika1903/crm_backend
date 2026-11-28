import { db } from '../../database/db.js';

export function listNotifications(userId: number) {
    return db.all(`WITH alerts AS (
      SELECT m.id,m.subject,m.message_type,m.sender_id,m.student_id,m.read_at,s.name sender,u.name student,
        'message' kind,'message:'||m.id notification_key,m.created_at occurred_at,s.name actor
      FROM learning_messages m JOIN users s ON s.id=m.sender_id JOIN users u ON u.id=m.student_id
      WHERE m.student_id=? AND m.student_notification_read_at IS NULL
      UNION ALL
      SELECT m.id,m.subject,m.message_type,m.sender_id,m.student_id,m.read_at,s.name,u.name,
        'seen','seen:'||m.id,m.read_at,u.name
      FROM learning_messages m JOIN users s ON s.id=m.sender_id JOIN users u ON u.id=m.student_id
      WHERE m.sender_id=? AND m.read_at IS NOT NULL AND m.receipt_seen_at IS NULL
      UNION ALL
      SELECT m.id,m.subject,m.message_type,m.sender_id,m.student_id,m.read_at,s.name,u.name,
        'reply','reply:'||r.id,r.created_at,a.name
      FROM learning_message_replies r JOIN learning_messages m ON m.id=r.message_id
      JOIN users s ON s.id=m.sender_id JOIN users u ON u.id=m.student_id JOIN users a ON a.id=r.author_id
      WHERE r.recipient_id=? AND r.notification_read_at IS NULL
    ) SELECT *,COUNT(*) OVER() total FROM alerts ORDER BY occurred_at DESC,notification_key DESC LIMIT 50`,userId,userId,userId);
}

export function markNotificationRead(kind: string, id: string, userId: number) {
    if(kind==='message')return db.all(`UPDATE learning_messages SET student_notification_read_at=COALESCE(student_notification_read_at,CURRENT_TIMESTAMP::text) WHERE id=? AND student_id=? RETURNING id`,id,userId);
    if(kind==='seen')return acknowledgeReceipt(id,userId);
    return db.all(`UPDATE learning_message_replies SET notification_read_at=COALESCE(notification_read_at,CURRENT_TIMESTAMP::text) WHERE id=? AND recipient_id=? RETURNING id`,id,userId);
}

export function listReplies(messageId: string) {
    return db.all(`SELECT r.id,r.message_id,r.author_id,r.body,r.created_at,u.name author FROM learning_message_replies r
      JOIN users u ON u.id=r.author_id WHERE r.message_id=? ORDER BY r.created_at,r.id`,messageId);
}

export function insertReply(id: string, messageId: string, authorId: number, body: string) {
    return db.all(`INSERT INTO learning_message_replies (id,message_id,author_id,recipient_id,body)
      SELECT ?,m.id,?,CASE WHEN m.sender_id=? THEN m.student_id ELSE m.sender_id END,?
      FROM learning_messages m JOIN users s ON s.id=m.sender_id JOIN users u ON u.id=m.student_id
      WHERE m.id=? AND (m.sender_id=? OR m.student_id=?) AND s.active=1 AND u.active=1 RETURNING id`,
      id,authorId,authorId,body,messageId,authorId,authorId);
}

export function clearConversationAlerts(messageId: string, userId: number) {
    return db.execute(`UPDATE learning_message_replies SET notification_read_at=COALESCE(notification_read_at,CURRENT_TIMESTAMP::text)
      WHERE message_id=? AND recipient_id=?`,messageId,userId);
}

export function acknowledgeReceipt(messageId: string, senderId: number) {
    return db.all(`UPDATE learning_messages SET receipt_seen_at=COALESCE(receipt_seen_at,CURRENT_TIMESTAMP::text)
      WHERE id=? AND sender_id=? AND read_at IS NOT NULL RETURNING id`,messageId,senderId);
}

export function findMessage(messageId: string) {
    return db.get(`SELECT m.*,s.name sender,u.name student,c.name course,e.batch,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('id',f.id,'name',f.name,'size',f.size) ORDER BY f.name,f.id)
        FROM learning_message_files f WHERE f.message_id=m.id),'[]'::jsonb) files
      FROM learning_messages m JOIN users s ON s.id=m.sender_id JOIN users u ON u.id=m.student_id
      JOIN enrolments e ON e.id=m.enrolment_id JOIN courses c ON c.id=e.course_id WHERE m.id=?`,messageId);
}

export function listMessages(userId: number, student: boolean, canManage: boolean) {
    const scope = canManage ? '' : student ? 'WHERE m.student_id=?' : 'WHERE m.sender_id=?';
    return db.all(`SELECT m.*,s.name sender,u.name student,c.name course,e.batch,
      (SELECT COUNT(*) FROM learning_message_replies r WHERE r.message_id=m.id AND r.recipient_id=? AND r.notification_read_at IS NULL) unread_reply_count,
      (SELECT r.body FROM learning_message_replies r WHERE r.message_id=m.id ORDER BY r.created_at DESC,r.id DESC LIMIT 1) last_reply_body,
      GREATEST(m.created_at,COALESCE((SELECT MAX(r.created_at) FROM learning_message_replies r WHERE r.message_id=m.id),m.created_at)) last_activity_at,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('id',f.id,'name',f.name,'size',f.size) ORDER BY f.name,f.id)
        FROM learning_message_files f WHERE f.message_id=m.id),'[]'::jsonb) files
      FROM learning_messages m JOIN users s ON s.id=m.sender_id JOIN users u ON u.id=m.student_id
      JOIN enrolments e ON e.id=m.enrolment_id JOIN courses c ON c.id=e.course_id
      ${scope} ORDER BY last_activity_at DESC,m.id DESC LIMIT 100`, userId, ...(canManage ? [] : [userId]));
}

export function sendMessage(messageId: string, enrolmentId: number, senderId: number, canManage: boolean, subject: string, body: string, messageType: string, leaveFrom: string | null, leaveTo: string | null, files: Array<{id: string; name: string; content: Buffer}>) {
    // Check the current assignment and insert in one statement, so a stale form
    // cannot send to another trainer's student after reassignment.
    return db.all(`WITH sent AS (
      INSERT INTO learning_messages (id,enrolment_id,sender_id,student_id,subject,body,message_type,leave_from,leave_to)
      SELECT ?,e.id,?,e.student_id,?,?,?,?,? FROM enrolments e JOIN users u ON u.id=e.student_id
      WHERE e.id=? AND e.enrolment_status='Active' AND u.active=1 AND u.role='student' AND (? OR e.trainer_id=?) RETURNING id
    ), saved_files AS (
      INSERT INTO learning_message_files (id,message_id,name,size,content)
      SELECT f->>'id',sent.id,f->>'name',(f->>'size')::integer,decode(f->>'data','base64')
      FROM sent CROSS JOIN jsonb_array_elements(?::jsonb) f RETURNING id
    ) SELECT id FROM sent`,
      messageId, senderId, subject, body, messageType, leaveFrom, leaveTo, enrolmentId, canManage, senderId,
      JSON.stringify(files.map(file => ({id:file.id,name:file.name,size:file.content.length,data:file.content.toString('base64')}))));
}

export function findMessageFile(fileId: string) {
    return db.get(`SELECT f.*,m.sender_id,m.student_id FROM learning_message_files f
      JOIN learning_messages m ON m.id=f.message_id WHERE f.id=?`, fileId);
}

export function sendAnnouncement(seed: string, senderId: number, canManage: boolean, scope: string, enrolmentId: number | null, subject: string, body: string, files: Array<{id:string;name:string;content:Buffer}>) {
    return db.all(`WITH eligible AS (
      SELECT e.id,e.student_id FROM enrolments e JOIN users u ON u.id=e.student_id
      WHERE e.enrolment_status='Active' AND u.active=1 AND u.role='student' AND (? OR e.trainer_id=?)
        AND (?='all' OR (e.course_id,e.batch)=(SELECT b.course_id,b.batch FROM enrolments b WHERE b.id=? AND (? OR b.trainer_id=?)))
    ), sent AS (
      INSERT INTO learning_messages (id,enrolment_id,sender_id,student_id,subject,body,message_type)
      SELECT md5(?||':'||e.id::text)::uuid::text,e.id,?,e.student_id,?,?,'Announcement'
      FROM eligible e WHERE (SELECT COUNT(*) FROM eligible) BETWEEN 1 AND 100 RETURNING id
    ), saved_files AS (
      INSERT INTO learning_message_files (id,message_id,name,size,content)
      SELECT md5((f->>'id')||':'||sent.id)::uuid::text,sent.id,f->>'name',(f->>'size')::integer,decode(f->>'data','base64')
      FROM sent CROSS JOIN jsonb_array_elements(?::jsonb) f RETURNING id
    ) SELECT id FROM sent`,canManage,senderId,scope,enrolmentId,canManage,senderId,seed,senderId,subject,body,
      JSON.stringify(files.map(f=>({id:f.id,name:f.name,size:f.content.length,data:f.content.toString('base64')}))));
}

export function markMessageRead(messageId: string, studentId: number) {
    return db.all(`UPDATE learning_messages SET read_at=COALESCE(read_at,CURRENT_TIMESTAMP::text),student_notification_read_at=COALESCE(student_notification_read_at,CURRENT_TIMESTAMP::text)
      WHERE id=? AND student_id=? RETURNING id,read_at`, messageId, studentId);
}

export function findTask(...values: unknown[]) {
    return db.get(`SELECT t.*,s.name student,r.name trainer,c.name course,e.batch,e.enrolment_status FROM learning_tasks t JOIN users s ON s.id=t.student_id JOIN users r ON r.id=t.trainer_id JOIN enrolments e ON e.id=t.enrolment_id JOIN courses c ON c.id=e.course_id WHERE t.id=?`, ...values);
}

export function insertEvent(...values: unknown[]) {
    return db.execute('INSERT INTO learning_events (task_id,actor_id,kind) VALUES (?,?,?)', ...values);
}

export function updateTaskStatus(...values: unknown[]) {
    return db.execute('UPDATE learning_tasks SET status=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP::text WHERE id=?', ...values);
}

export function listTasks(scope: any, ...values: unknown[]) {
    return db.all(`SELECT t.*,s.name student,r.name trainer,c.name course,e.batch,(SELECT COUNT(*) FROM learning_submissions x WHERE x.task_id=t.id) submission_count FROM learning_tasks t JOIN users s ON s.id=t.student_id JOIN users r ON r.id=t.trainer_id JOIN enrolments e ON e.id=t.enrolment_id JOIN courses c ON c.id=e.course_id ${scope || 'WHERE TRUE'} AND e.enrolment_status='Active' ORDER BY t.due_date,t.id DESC`, ...values);
}

export function listEvents(scope: any, ...values: unknown[]) {
    return db.all(`SELECT v.*,u.name actor,t.title,t.student_id,t.trainer_id,s.name student,r.name trainer,c.name course,((v.created_at::timestamptz AT TIME ZONE 'UTC') + INTERVAL '5 hours 30 minutes')::date::text activity_date FROM learning_events v JOIN learning_tasks t ON t.id=v.task_id JOIN users u ON u.id=v.actor_id JOIN users s ON s.id=t.student_id JOIN users r ON r.id=t.trainer_id JOIN enrolments e ON e.id=t.enrolment_id JOIN courses c ON c.id=e.course_id ${scope} ORDER BY v.created_at DESC,v.id DESC`, ...values);
}

export function listRoster(canManage: boolean, ...values: unknown[]) {
    return db.all(`SELECT e.id,e.student_id,e.trainer_id,e.batch_id,s.name student,s.email,c.name course,e.course_id,e.batch,e.batch_timing,e.class_days,e.start_time,e.end_time,e.progress,e.placement,e.start_date,r.name trainer FROM enrolments e JOIN users s ON s.id=e.student_id JOIN courses c ON c.id=e.course_id LEFT JOIN users r ON r.id=e.trainer_id WHERE s.active=1 AND e.enrolment_status='Active' ${canManage ? '' : 'AND e.trainer_id=?'} ORDER BY s.name,c.name`, ...values);
}

export function findAssignedEnrolment(enrolmentId: number, trainerId: number) {
    return db.get(`SELECT e.* FROM enrolments e JOIN users s ON s.id=e.student_id
      WHERE e.id=? AND e.trainer_id=? AND e.enrolment_status='Active' AND s.active=1 AND s.role='student' FOR UPDATE OF e`,enrolmentId,trainerId);
}

export function updateAssignedProgress(progress: number, enrolmentId: number, trainerId: number) {
    return db.all(`UPDATE enrolments e SET progress=? WHERE e.id=? AND e.trainer_id=? AND e.enrolment_status='Active'
      AND EXISTS (SELECT 1 FROM users s WHERE s.id=e.student_id AND s.active=1 AND s.role='student') RETURNING e.id`,progress,enrolmentId,trainerId);
}

export function listTrainers(...values: unknown[]) {
    return db.all("SELECT id,name FROM users WHERE active=1 AND role='counsellor' AND access_profile='trainer' ORDER BY name", ...values);
}

export function findEnrolment(id: number, lock = false) {
    return db.get(`SELECT e.*,u.active FROM enrolments e JOIN users u ON u.id=e.student_id WHERE e.id=?${lock ? ' FOR UPDATE OF e' : ''}`, id);
}

export function findAssignableTrainer(...values: unknown[]) {
    return db.get("SELECT id FROM users WHERE id=? AND active=1 AND access_profile='trainer' AND role='counsellor'", ...values);
}

export function updateTrainer(...values: unknown[]) {
    return db.execute("UPDATE enrolments SET trainer_id=?,batch_timing=?,class_days=?,start_time=?,end_time=? WHERE id=? AND batch_id IS NULL AND enrolment_status='Active'", ...values);
}

export function findStudentEnrolment(...values: unknown[]) {
    return db.get("SELECT e.*,u.active FROM enrolments e JOIN users u ON u.id=e.student_id WHERE e.id=? AND e.enrolment_status='Active'", ...values);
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

export function listTaskFiles(taskId: number) {
    return db.all('SELECT id,name,size FROM learning_task_files WHERE task_id=? ORDER BY id', taskId);
}

export function insertTaskFile(taskId: number, name: string, size: number, content: Buffer) {
    return db.execute('INSERT INTO learning_task_files (task_id,name,size,content) VALUES (?,?,?,?)', taskId, name, size, content);
}

export function findTaskFile(fileId: number) {
    return db.get('SELECT * FROM learning_task_files WHERE id=?', fileId);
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
