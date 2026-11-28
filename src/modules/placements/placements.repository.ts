import { db } from '../../database/db.js';
export const profileFields = 'id,enrolment_id,skills,resume_name,project_url,project_status,assessment_score,assessment_result,training_notes,training_confirmed_by,training_confirmed_at,readiness,mock_result,mock_link,review_notes,reviewed_by,ready_at,revision,updated_at';
export function enrolment(id: number, lock = false) {
    return db.get(`SELECT e.id,e.student_id,e.trainer_id,e.progress,e.enrolment_status,e.placement,c.name course,u.name student,u.email,u.active student_active,tr.name trainer
      FROM enrolments e JOIN courses c ON c.id=e.course_id JOIN users u ON u.id=e.student_id
      LEFT JOIN users tr ON tr.id=e.trainer_id WHERE e.id=?${lock ? ' FOR UPDATE OF e' : ''}`, id);
}
export function profile(id: number) {
    return db.get(`SELECT ${profileFields},(SELECT name FROM users WHERE users.id=placement_profiles.reviewed_by) reviewed_by_name
      FROM placement_profiles WHERE enrolment_id=?`, id);
}
export function ensureProfile(id: number) {
    return db.execute('INSERT INTO placement_profiles (enrolment_id) VALUES (?) ON CONFLICT (enrolment_id) DO NOTHING', id);
}
export function list(user: { id: number; role: string; access_profile?: string }) {
    const scope = user.role === 'student' ? 'e.student_id=?' : user.access_profile === 'trainer' ? 'e.trainer_id=?' : '(e.progress=100 OR p.id IS NOT NULL)';
    return db.all(`SELECT e.id,e.student_id,e.enrolment_status,e.placement,e.progress,u.name student,u.email,c.name course,tr.name trainer,
      COALESCE(p.readiness,'Draft') readiness,p.training_confirmed_at,p.resume_name,p.updated_at
      FROM enrolments e JOIN users u ON u.id=e.student_id JOIN courses c ON c.id=e.course_id
      LEFT JOIN users tr ON tr.id=e.trainer_id LEFT JOIN placement_profiles p ON p.enrolment_id=e.id
      WHERE ${scope} ORDER BY e.id DESC`, ...((user.role === 'student' || user.access_profile === 'trainer') ? [user.id] : []));
}
export function saveStudent(id: number, skills: string, project: string, readiness: string, resume?: { name: string; content: Buffer }) {
    return db.execute(`UPDATE placement_profiles SET skills=?,
      training_confirmed_by=CASE WHEN project_url<>? THEN NULL ELSE training_confirmed_by END,
      training_confirmed_at=CASE WHEN project_url<>? THEN NULL ELSE training_confirmed_at END,
      project_status=CASE WHEN project_url<>? THEN 'Not submitted' ELSE project_status END,
      project_url=?,readiness=?,ready_at=NULL,
      revision=revision+1,updated_at=CURRENT_TIMESTAMP::text${resume ? ',resume_name=?,resume_content=?' : ''} WHERE enrolment_id=?`,
    skills, project, project, project, project, readiness, ...(resume ? [resume.name, resume.content] : []), id);
}
export function saveTraining(id: number, project: string, result: string, score: number | null, notes: string, trainerId: number | null) {
    return db.execute(`UPDATE placement_profiles SET project_status=?,assessment_result=?,assessment_score=?,training_notes=?,
      training_confirmed_by=?,training_confirmed_at=CASE WHEN ?::integer IS NULL THEN NULL ELSE CURRENT_TIMESTAMP::text END,
      readiness=CASE WHEN readiness='Draft' THEN 'Draft' ELSE 'Not ready' END,ready_at=NULL,
      revision=revision+1,updated_at=CURRENT_TIMESTAMP::text WHERE enrolment_id=?`, project, result, score, notes, trainerId, trainerId, id);
}
export function saveReview(id: number, readiness: string, mockResult: string, mockLink: string, notes: string, reviewer: number) {
    return db.execute(`UPDATE placement_profiles SET readiness=?,mock_result=?,mock_link=?,review_notes=?,reviewed_by=?,
      ready_at=CASE WHEN ?='Ready for placement' THEN CURRENT_TIMESTAMP::text ELSE NULL END,
      revision=revision+1,updated_at=CURRENT_TIMESTAMP::text WHERE enrolment_id=?`, readiness, mockResult, mockLink, notes, reviewer, readiness, id);
}
export function resume(id: number) {
    return db.get('SELECT resume_name name,resume_content content FROM placement_profiles WHERE enrolment_id=?', id);
}
export function notifyUser(userId: number, enrolmentId: number, message: string) {
    return db.execute('INSERT INTO placement_notifications (user_id,enrolment_id,message) VALUES (?,?,?)', userId, enrolmentId, message);
}
export function notifyReviewers(enrolmentId: number, message: string) {
    return db.execute(`INSERT INTO placement_notifications (user_id,enrolment_id,message)
      SELECT id,?,? FROM users WHERE active=1 AND role='admin' AND access_profile IN ('','administrator','placement')`, enrolmentId, message);
}
export function notifications(userId: number) {
    return db.all('SELECT id,enrolment_id,message,created_at FROM placement_notifications WHERE user_id=? AND read_at IS NULL ORDER BY id DESC LIMIT 50', userId);
}
export function readNotification(id: number, userId: number) {
    return db.execute('UPDATE placement_notifications SET read_at=CURRENT_TIMESTAMP::text WHERE id=? AND user_id=?', id, userId);
}

export function interviews(enrolmentId: number) {
    return db.all(`SELECT i.id,i.starts_at,i.ends_at,i.meeting_url,i.instructions,i.email_status,i.email_error,i.interviewer_id,i.status,i.result,i.feedback,i.completed_at,i.updated_at,up.name updated_by_name,u.name interviewer
      FROM placement_mock_interviews i JOIN users u ON u.id=i.interviewer_id LEFT JOIN users up ON up.id=i.updated_by
      WHERE i.enrolment_id=? ORDER BY i.starts_at DESC,i.id DESC`, enrolmentId);
}
