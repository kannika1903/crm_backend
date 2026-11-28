import { db } from '../../database/db.js';

export const courseDuration = (id: number) => db.get('SELECT duration FROM courses WHERE id=?', id);

export const plan = (id: number) => db.get('SELECT * FROM delivery_plans WHERE batch_id=?', id);
export const topics = (id: number) => db.all(`SELECT t.*,x.report_id FROM delivery_topics t
 LEFT JOIN delivery_report_topics x ON x.topic_id=t.id WHERE t.batch_id=? ORDER BY t.week_number,t.id`, id);
export const reports = (id: number) => db.all('SELECT * FROM delivery_reports WHERE batch_id=? ORDER BY week_number', id);
export const report = (id: number, week: number) => db.get('SELECT * FROM delivery_reports WHERE batch_id=? AND week_number=?', id, week);
export function summaries(scope: string, userId: number) {
    return db.all(`SELECT b.id,b.name,b.trainer_id,u.name trainer,c.name course,b.start_date,b.status batch_status,
      p.planned_weeks,p.planned_start,p.planned_end,p.status delivery_status,p.completion_date,
      (SELECT COUNT(*) FROM delivery_topics t WHERE t.batch_id=b.id) total_topics,
      (SELECT COUNT(*) FROM delivery_topics t JOIN delivery_report_topics x ON x.topic_id=t.id WHERE t.batch_id=b.id) delivered_topics,
      (SELECT COUNT(*) FROM delivery_reports r WHERE r.batch_id=b.id) submitted_reports
      FROM batches b JOIN users u ON u.id=b.trainer_id JOIN courses c ON c.id=b.course_id
      LEFT JOIN delivery_plans p ON p.batch_id=b.id
      ${scope === 'trainer' ? 'WHERE b.trainer_id=?' : scope === 'student' ? "WHERE EXISTS(SELECT 1 FROM enrolments e WHERE e.batch_id=b.id AND e.student_id=? AND e.enrolment_status='Active')" : ''}
      ORDER BY b.start_date DESC,b.id DESC`, ...(scope === 'admin' ? [] : [userId]));
}
