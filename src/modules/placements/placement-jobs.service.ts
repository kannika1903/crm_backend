// @ts-nocheck
import { requireFeeClearance } from './fee-clearance.js';
import { requireOpenPlacement } from './placements.validation.js';
import { db, transaction } from '../../database/db.js';
import { allowed } from '../../middleware/access.js';
import { str, date, choice, integer, fail } from '../../shared/validation.js';
import * as repository from './placements.repository.js';
import { recordAudit } from '../audit/audit.service.js';

export const applicationTransitions = {
    Applied: ['Shortlisted', 'Rejected', 'Withdrawn'],
    Shortlisted: ['Interview scheduled', 'Rejected', 'Withdrawn'],
    'Interview scheduled': ['Offered', 'Rejected', 'Withdrawn'],
    Offered: ['Joined', 'Offer declined', 'Withdrawn'],
    Joined: [], Rejected: [], Withdrawn: [], 'Offer declined': [],
};
const columns = `a.id,a.job_id,a.enrolment_id,a.student_id,a.status,a.notes,a.joined_on,a.revision,a.created_at,a.updated_at,
 j.company,j.title,j.location,j.work_mode,j.skills,j.description,j.deadline,u.name student,c.name course`;
const joins = `FROM placement_applications a JOIN placement_jobs j ON j.id=a.job_id
 JOIN users u ON u.id=a.student_id JOIN enrolments e ON e.id=a.enrolment_id JOIN courses c ON c.id=e.course_id`;
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
function staff(user) {
    return user.role === 'admin' && allowed(user, 'placements', true);
}
function authorize(user) {
    if (!staff(user)) fail(403, 'Only placement staff or administrators can manage jobs and applications.');
}
function applicationReader(user) {
    if (!staff(user) && !(user.role === 'student' && allowed(user, 'placements'))) fail(403, 'Application access is not permitted.');
}
function revision(value, current) {
    if (integer(value, 'Revision') !== current) fail(409, 'This record changed. Refresh before saving.');
}
export function listJobs(user) {
    authorize(user);
    return db.all('SELECT * FROM placement_jobs ORDER BY id DESC');
}
export function candidates(user) {
    authorize(user);
    return db.all(`SELECT e.id,e.student_id,u.name student,c.name course,p.skills
      FROM enrolments e JOIN users u ON u.id=e.student_id JOIN courses c ON c.id=e.course_id
      JOIN placement_profiles p ON p.enrolment_id=e.id
      WHERE e.enrolment_status='Active' AND e.placement<>'Placed' AND u.active=1 AND p.readiness='Ready for placement'
      AND e.progress=100 AND p.training_confirmed_at IS NOT NULL AND p.resume_name<>'' AND p.skills<>''
      AND p.project_status='Approved' AND p.assessment_result='Passed'
      AND COALESCE((SELECT CASE WHEN i.status='Completed' THEN i.result ELSE 'Not conducted' END
        FROM placement_mock_interviews i WHERE i.enrolment_id=e.id ORDER BY i.starts_at DESC,i.id DESC LIMIT 1),p.mock_result)='Passed'
      ORDER BY u.name,e.id`);
}
export async function saveJob(input) {
    authorize(input.user);
    const body = input.body;
    const values = [str(body.company, 'Company', 150), str(body.title, 'Job title', 150), str(body.skills, 'Required skills', 2000),
        str(body.location, 'Location', 150), choice(body.work_mode, ['Onsite', 'Hybrid', 'Remote'], 'work mode'), date(body.deadline, 'Application deadline')];
    if (typeof (body.description ?? '') !== 'string' || (body.description ?? '').length > 5000) fail(400, 'Description must be at most 5000 characters.');
    const status = choice(body.status ?? 'Open', ['Open', 'Closed'], 'job status');
    if (status === 'Open' && values[5] < today()) fail(400, 'An open job needs a current or future application deadline.');
    return transaction(async () => {
        let id;
        if (input.params?.jobId) {
            id = integer(input.params.jobId, 'Job');
            const before = await db.get('SELECT * FROM placement_jobs WHERE id=? FOR UPDATE', id);
            if (!before) fail(404, 'Job opening not found.');
            revision(body.revision, before.revision);
            if ((before.company !== values[0] || before.title !== values[1]) && await db.get('SELECT id FROM placement_applications WHERE job_id=? LIMIT 1', id)) fail(409, 'A job with applications must keep its company and role. Create a separate opening for a different role.');
            await db.execute(`UPDATE placement_jobs SET company=?,title=?,skills=?,location=?,work_mode=?,deadline=?,description=?,status=?,
              revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id=?`, ...values, (body.description ?? '').trim(), status, id);
        } else {
            id = (await db.execute(`INSERT INTO placement_jobs (company,title,skills,location,work_mode,deadline,description,status,created_by) VALUES (?,?,?,?,?,?,?,?,?)`,
                ...values, (body.description ?? '').trim(), status, input.user.id)).id;
        }
        await recordAudit(input.user, input.params?.jobId ? 'Job opening updated' : 'Job opening created', 'placement_job', id, { label: `${values[0]} · ${values[1]}` });
        return { id };
    });
}
export function listApplications(user) {
    applicationReader(user);
    return db.all(`SELECT ${columns} ${joins}${staff(user) ? '' : ' WHERE a.student_id=?'} ORDER BY a.id DESC`, ...(staff(user) ? [] : [user.id]));
}
export async function applicationHistory(input) {
    applicationReader(input.user);
    const id = integer(input.params.applicationId, 'Application');
    const row = await db.get(`SELECT ${columns}${staff(input.user) ? ',a.consent_notes,a.consent_at' : ''} ${joins} WHERE a.id=?${staff(input.user) ? '' : ' AND a.student_id=?'}`, id, ...(staff(input.user) ? [] : [input.user.id]));
    if (!row) fail(404, 'Application not found.');
    const events = await db.all(`SELECT h.id,h.status,h.notes,h.created_at,u.name actor FROM placement_application_events h
      JOIN users u ON u.id=h.actor_id WHERE h.application_id=? ORDER BY h.id`, id);
    return { application: row, events };
}
export async function createApplication(input) {
    authorize(input.user);
    const jobId = integer(input.body.job_id, 'Job');
    const enrolmentId = integer(input.body.enrolment_id, 'Student enrolment');
    if (input.body.consent !== 'yes') fail(400, 'Confirm that the student agreed to this job application and sharing their profile.');
    const consent = str(input.body.consent_notes, 'Student agreement details', 1000);
    const notes = str(input.body.notes, 'Application notes', 3000);
    return transaction(async () => {
        const job = await db.get('SELECT * FROM placement_jobs WHERE id=? FOR UPDATE', jobId);
        if (!job || job.status !== 'Open' || job.deadline < today()) fail(409, 'This job is closed or its application deadline has passed.');
        const enrolment = await repository.enrolment(enrolmentId, true);
        if (!enrolment || enrolment.enrolment_status !== 'Active' || enrolment.student_active !== 1) fail(409, 'Select an active student enrolment.');
        requireOpenPlacement(enrolment);
        await requireFeeClearance(enrolmentId);
        const profile = await repository.profile(enrolmentId);
        const latest = (await repository.interviews(enrolmentId))[0];
        const mock = latest ? (latest.status === 'Completed' ? latest.result : 'Not conducted') : profile?.mock_result;
        if (!profile || profile.readiness !== 'Ready for placement' || enrolment.progress !== 100 || !profile.training_confirmed_at || !profile.resume_name || !profile.skills || profile.project_status !== 'Approved' || profile.assessment_result !== 'Passed' || mock !== 'Passed') fail(409, 'The student must have a current, approved placement profile and passed mock interview.');
        const duplicate = await db.get('SELECT id FROM placement_applications WHERE job_id=? AND student_id=?', jobId, enrolment.student_id);
        if (duplicate) fail(409, 'This student already has an application for this job. Open the existing application.');
        const id = (await db.execute(`INSERT INTO placement_applications (job_id,enrolment_id,student_id,consent_by,consent_notes,notes) VALUES (?,?,?,?,?,?)`,
            jobId, enrolmentId, enrolment.student_id, input.user.id, consent, notes)).id;
        await db.execute('INSERT INTO placement_application_events (application_id,status,notes,actor_id) VALUES (?,?,?,?)', id, 'Applied', notes, input.user.id);
        await repository.notifyUser(enrolment.student_id, enrolmentId, `Application recorded: ${job.title} at ${job.company}. Status: Applied. ${notes}`);
        await recordAudit(input.user, 'Job application recorded', 'placement_application', id, { label: `${enrolment.student} · ${job.company}` });
        return { id };
    });
}
export async function updateApplication(input) {
    authorize(input.user);
    const id = integer(input.params.applicationId, 'Application');
    const status = choice(input.body.status, Object.keys(applicationTransitions), 'application status');
    const notes = str(input.body.notes, 'Status notes', 3000);
    const joinedOn = status === 'Joined' ? date(input.body.joined_on, 'Joining date') : null;
    if (joinedOn && joinedOn > today()) fail(400, 'Confirm joining only after the student has actually joined.');
    return transaction(async () => {
        const row = await db.get('SELECT * FROM placement_applications WHERE id=? FOR UPDATE', id);
        if (!row) fail(404, 'Application not found.');
        revision(input.body.revision, row.revision);
        if (!applicationTransitions[row.status]?.includes(status)) fail(409, 'This status transition is not permitted. Refresh the application.');
        if (joinedOn && joinedOn < new Date(row.created_at).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })) fail(400, 'Joining cannot be before the application date.');
        if (status === 'Joined' && input.body.joining_confirmed !== 'yes') fail(400, 'Confirm that the student has actually joined the company.');
        if (status === 'Interview scheduled') {
            const enrolment = await repository.enrolment(row.enrolment_id, true);
            if (!enrolment || enrolment.enrolment_status !== 'Active' || enrolment.student_active !== 1) fail(409, 'Select an active student enrolment.');
            requireOpenPlacement(enrolment);
            await requireFeeClearance(row.enrolment_id);
        }
        if (status === 'Joined') {
            const enrolment = await repository.enrolment(row.enrolment_id, true);
            if (!enrolment || enrolment.enrolment_status !== 'Active' || enrolment.student_active !== 1) fail(409, 'Confirm joining against an active student enrolment.');
        }
        await db.execute(`UPDATE placement_applications SET status=?,notes=?,joined_on=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id=?`, status, notes, joinedOn, id);
        await db.execute('INSERT INTO placement_application_events (application_id,status,notes,actor_id) VALUES (?,?,?,?)', id, status, notes, input.user.id);
        if (status === 'Joined') await db.execute("UPDATE enrolments SET placement='Placed' WHERE id=?", row.enrolment_id);
        await repository.notifyUser(row.student_id, row.enrolment_id, `Job application #${id}: ${status}. ${notes}`);
        await recordAudit(input.user, 'Job application status updated', 'placement_application', id, { label: `Application #${id} · ${status}` });
        return { ok: true };
    });
}
