// @ts-nocheck
import { db, transaction } from '../../database/db.js';
import { allowed } from '../../middleware/access.js';
import { date, integer, choice, fail } from '../../shared/validation.js';
import { recordAudit } from '../audit/audit.service.js';
import { findBatch } from './batches.repository.js';

export const attendanceToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now()));
async function accessibleBatch(input, lock = false) {
    if (!allowed(input.user, 'attendance')) fail(403, 'Attendance access is not permitted.');
    const batch = await findBatch(integer(input.params.id, 'Batch'), lock);
    if (!batch || (input.user.access_profile === 'trainer' && batch.trainer_id !== input.user.id)) fail(404, 'Batch not found.');
    return batch;
}
function classDate(value, batch) {
    const day = date(value, 'Class date');
    if (day > attendanceToday()) fail(400, 'Attendance cannot be marked for a future date.');
    if (day < batch.start_date) fail(400, 'Class date cannot be before the batch start date.');
    const startsAt = Date.parse(`${day}T${batch.start_time}:00+05:30`);
    if (Date.now() < startsAt) fail(400, `Attendance opens at ${batch.start_time} IST on ${day}, when the class starts.`);
    return day;
}
export async function getAttendance(input) {
    const batch = await accessibleBatch(input);
    const day = classDate(input.query.date, batch);
    // Previously marked students remain visible if they later move to another batch.
    const rows = await db.all(`SELECT e.id,e.student_id,u.name,u.email,e.start_date,a.status,a.updated_at,marker.name marked_by
      FROM enrolments e JOIN users u ON u.id=e.student_id
      LEFT JOIN batch_attendance a ON a.enrolment_id=e.id AND a.batch_id=? AND a.class_date=?
      LEFT JOIN users marker ON marker.id=a.marked_by
      WHERE a.id IS NOT NULL OR (e.batch_id=? AND e.enrolment_status='Active' AND u.active=1 AND e.start_date<=?) ORDER BY u.name,e.id`, batch.id, day, batch.id, day);
    return { batch, date: day, rows };
}
export async function saveAttendance(input) {
    if (!allowed(input.user, 'attendance', true)) fail(403, 'Marking attendance is not permitted.');
    return transaction(async () => {
        const batch = await accessibleBatch(input, true);
        const day = classDate(input.body.date, batch);
        if (batch.status !== 'Active') fail(409, 'Only active batches can have attendance updated.');
        const entries = input.body.entries;
        if (!Array.isArray(entries) || !entries.length || entries.length > 200) fail(400, 'Select attendance for 1 to 200 students.');
        const seen = new Set();
        const changes = [];
        for (const entry of entries) {
            const enrolmentId = integer(entry?.enrolment_id, 'Enrolment');
            const status = choice(entry?.status, ['Present', 'Absent', 'Leave'], 'attendance status');
            if (seen.has(enrolmentId)) fail(400, 'A student appears more than once in this register.');
            seen.add(enrolmentId);
            const before = await db.get('SELECT * FROM batch_attendance WHERE batch_id=? AND class_date=? AND enrolment_id=?', batch.id, day, enrolmentId);
            const enrolment = await db.get('SELECT e.*,u.active FROM enrolments e JOIN users u ON u.id=e.student_id WHERE e.id=? FOR UPDATE OF e', enrolmentId);
            if (!enrolment || (!before && (enrolment.batch_id !== batch.id || !enrolment.active))) fail(400, 'Choose a student enrolled in this batch.');
            if (!before && enrolment.enrolment_status === 'Transferred') fail(409, 'New attendance cannot be recorded for a transferred enrolment.');
            if (!before && day < enrolment.start_date) fail(400, 'Attendance cannot be before the student joining date.');
            if (before?.status !== status) changes.push({ before, enrolmentId, status });
        }
        for (const { before, enrolmentId, status } of changes) {
            const result = await db.execute(`INSERT INTO batch_attendance (batch_id,enrolment_id,class_date,status,marked_by)
              VALUES (?,?,?,?,?) ON CONFLICT (batch_id,enrolment_id,class_date)
              DO UPDATE SET status=EXCLUDED.status,marked_by=EXCLUDED.marked_by,updated_at=CURRENT_TIMESTAMP::text`, batch.id, enrolmentId, day, status, input.user.id);
            await recordAudit(input.user, before ? 'Attendance corrected' : 'Attendance recorded', 'attendance', result.id, {
                before, after: { batch_id: batch.id, enrolment_id: enrolmentId, class_date: day, status }, label: `${batch.name} · ${day} · Enrolment #${enrolmentId}`,
            });
        }
        return { ok: true, updated: changes.length };
    });
}
export async function studentAttendance(user) {
    if (user.role !== 'student') return [];
    return db.all(`SELECT a.id,a.enrolment_id,a.class_date,a.status,b.name batch,c.name course
      FROM batch_attendance a JOIN enrolments e ON e.id=a.enrolment_id JOIN batches b ON b.id=a.batch_id
      JOIN courses c ON c.id=e.course_id WHERE e.student_id=? ORDER BY a.class_date DESC,a.id DESC`, user.id);
}
