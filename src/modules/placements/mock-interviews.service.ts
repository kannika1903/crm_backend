// @ts-nocheck
import { requireOpenPlacement } from './placements.validation.js';
import { db, transaction } from '../../database/db.js';
import { allowed } from '../../middleware/access.js';
import { date, integer, choice, fail } from '../../shared/validation.js';
import * as repository from './placements.repository.js';
import { sendGmailEmail, GmailDeliveryError } from '../recorded-demos/recorded-demos.mailer.js';
import { recordAudit } from '../audit/audit.service.js';

function authorize(user) {
    if (user.role !== 'admin' || !allowed(user, 'placements', true)) fail(403, 'Only placement staff or an administrator can schedule mock interviews.');
}
export function interviewers(user) {
    authorize(user);
    return db.all("SELECT id,name,access_profile FROM users WHERE active=1 AND ((role='admin' AND access_profile IN ('','administrator','placement')) OR (role='counsellor' AND access_profile='trainer')) ORDER BY name,id");
}
export function interviewTimes(body, now = Date.now()) {
    const day = date(body.interview_date, 'Interview date');
    if (![body.start_time, body.end_time].every(value => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value))) fail(400, 'Enter valid start and end times in IST.');
    const start = new Date(`${day}T${body.start_time}:00+05:30`);
    const end = new Date(`${day}T${body.end_time}:00+05:30`);
    if (start.getTime() <= now) fail(400, 'Schedule the interview in the future.');
    if (end <= start) fail(400, 'End time must be after start time on the same day.');
    return { start: start.toISOString(), end: end.toISOString() };
}
export async function scheduleInterview(input, deliver = sendGmailEmail) {
    authorize(input.user);
    const enrolmentId = integer(input.params.id, 'Enrolment');
    const interviewerId = integer(input.body.interviewer_id, 'Interviewer');
    const key = input.body.request_key;
    if (typeof key !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(key)) fail(400, 'Reopen the scheduling form and try again.');
    const instructions = input.body.instructions ?? '';
    if (typeof instructions !== 'string' || instructions.length > 3000) fail(400, 'Preparation instructions must be at most 3000 characters.');
    let url;
    try { url = new URL(input.body.meeting_url); } catch { fail(400, 'Enter the actual HTTPS meeting joining link.'); }
    if (url.protocol !== 'https:' || url.username || url.password || url.href.length > 1000 || url.pathname === '/') fail(400, 'Enter the actual HTTPS meeting joining link, not the provider home page.');
    const meeting = url.href;
    const saved = await transaction(async () => {
        // Lock the interviewer before checking overlaps, serializing concurrent bookings.
        const interviewer = await db.get("SELECT id,name,access_profile FROM users WHERE id=? AND active=1 AND ((role='admin' AND access_profile IN ('','administrator','placement')) OR (role='counsellor' AND access_profile='trainer')) FOR UPDATE", interviewerId);
        if (!interviewer) fail(400, 'Select an active placement officer, administrator or trainer.');
        const enrolment = await repository.enrolment(enrolmentId, true);
        if (!enrolment || enrolment.enrolment_status !== 'Active' || enrolment.student_active !== 1) fail(409, 'Select an active student enrolment.');
        requireOpenPlacement(enrolment);
        // A student may have several course enrolments. Serialize their bookings too.
        await db.get('SELECT id FROM users WHERE id=? FOR UPDATE', enrolment.student_id);
        if (interviewer.access_profile === 'trainer' && enrolment.trainer_id !== interviewerId) fail(400, 'Select the assigned trainer or a placement staff member.');
        const existing = await db.get('SELECT id,enrolment_id,created_by,email_status,email_error FROM placement_mock_interviews WHERE request_key=?', key);
        if (existing) {
            if (existing.enrolment_id !== enrolmentId || existing.created_by !== input.user.id) fail(409, 'This scheduling request is already in use. Reopen the form.');
            return { existing };
        }
        const times = interviewTimes(input.body);
        const profile = await repository.profile(enrolmentId);
        if (!profile || !['Awaiting review','Changes required','Not ready','Ready for placement'].includes(profile.readiness) || !profile.training_confirmed_at) fail(400, 'The student must submit a profile with confirmed training before an interview is scheduled.');
        const overlap = await db.get(`SELECT i.id FROM placement_mock_interviews i JOIN enrolments e ON e.id=i.enrolment_id
          WHERE i.status='Scheduled' AND (i.interviewer_id=? OR e.student_id=?) AND i.starts_at<?::timestamptz AND i.ends_at>?::timestamptz LIMIT 1`, interviewerId, enrolment.student_id, times.end, times.start);
        if (overlap) fail(409, 'The student or interviewer already has a mock interview at this time.');
        const inserted = await db.execute(`INSERT INTO placement_mock_interviews (enrolment_id,interviewer_id,created_by,request_key,starts_at,ends_at,meeting_url,instructions)
          VALUES (?,?,?,?,?::timestamptz,?::timestamptz,?,?)`, enrolmentId, interviewerId, input.user.id, key, times.start, times.end, meeting, instructions.trim());
        const when = `${input.body.interview_date}, ${input.body.start_time}–${input.body.end_time} IST`;
        const message = `Mock interview for ${enrolment.course}: ${when}. Interviewer: ${interviewer.name}. Open your placement profile for the joining link and preparation instructions.`;
        await repository.notifyUser(enrolment.student_id, enrolmentId, message);
        if (interviewerId !== enrolment.student_id) await repository.notifyUser(interviewerId, enrolmentId, `${enrolment.student}: ${message}`);
        await recordAudit(input.user, 'Mock interview scheduled', 'placement_profile', profile.id, { label: `${enrolment.student} · ${enrolment.course}` });
        return { id: inserted.id, enrolment, interviewer, when };
    });
    if (saved.existing) return { id: saved.existing.id, email_status: saved.existing.email_status, message: 'This interview was already scheduled. No additional email was sent.' };
    // External delivery happens after commit. Failed emails never discard a saved schedule.
    let status = 'Failed', reason = '', providerId = null;
    try {
        const result = await deliver({ recipient_email: saved.enrolment.email, subject: `Mock interview: ${saved.enrolment.course}`, text: [
            `Hi ${saved.enrolment.student},`, '', `Your ${saved.enrolment.course} mock interview is scheduled.`,
            `Date and time: ${saved.when}`, `Interviewer: ${saved.interviewer.name}`, `Join: ${meeting}`, '',
            instructions.trim() || 'Prepare your introduction, course fundamentals and project explanation.',
        ].join('\n') });
        status = result.sent ? 'Sent' : 'Failed';
        reason = result.sent ? '' : result.reason;
        providerId = result.messageId ?? null;
    } catch (error) {
        status = error instanceof GmailDeliveryError && error.uncertain ? 'Unconfirmed' : 'Failed';
        reason = error instanceof GmailDeliveryError ? error.message : 'Email could not be confirmed. Check the sender Gmail Sent folder before sending an invitation manually.';
    }
    await db.execute('UPDATE placement_mock_interviews SET email_status=?,email_error=?,provider_id=? WHERE id=?', status, reason, providerId, saved.id);
    return { id: saved.id, email_status: status, message: status === 'Sent' ? 'Interview scheduled and CRM notifications saved. Gmail accepted the student invitation.' : `Interview scheduled and CRM notifications saved. Email ${status.toLowerCase()}: ${reason}` };
}

export async function saveOutcome(input) {
    const staff = input.user.role === 'admin' && allowed(input.user, 'placements', true);
    const trainer = input.user.access_profile === 'trainer' && allowed(input.user, 'placements', true);
    if (!staff && !trainer) fail(403, 'Only placement staff or the assigned interviewer can update an interview.');
    const enrolmentId = integer(input.params.id, 'Enrolment');
    const interviewId = integer(input.params.interviewId, 'Interview');
    const status = choice(input.body.status, ['Completed', 'No-show', 'Cancelled'], 'interview status');
    const result = status === 'Completed' ? choice(input.body.result, ['Passed', 'Needs practice'], 'interview result') : null;
    const feedback = input.body.feedback;
    if (typeof feedback !== 'string' || !feedback.trim() || feedback.length > 3000) fail(400, 'Enter feedback or a reason, maximum 3000 characters.');
    return transaction(async () => {
        const enrolment = await repository.enrolment(enrolmentId, true);
        if (!enrolment || enrolment.enrolment_status !== 'Active' || enrolment.student_active !== 1) fail(409, 'Interview changes require an active student enrolment.');
        requireOpenPlacement(enrolment);
        const interview = await db.get('SELECT * FROM placement_mock_interviews WHERE id=? AND enrolment_id=? FOR UPDATE', interviewId, enrolmentId);
        if (!interview || (!staff && (interview.interviewer_id !== input.user.id || enrolment.trainer_id !== input.user.id))) fail(404, 'Interview not found.');
        if (interview.status !== 'Scheduled') fail(409, 'This interview has already been updated. Refresh the profile.');
        const now = Date.now();
        if (status === 'Completed' && new Date(interview.starts_at).getTime() > now) fail(400, 'An interview cannot be completed before its scheduled start.');
        if (status === 'No-show' && new Date(interview.ends_at).getTime() > now) fail(400, 'Mark no-show only after the scheduled end time.');
        await db.execute(`UPDATE placement_mock_interviews SET status=?,result=?,feedback=?,
          completed_at=CASE WHEN ?='Completed' THEN CURRENT_TIMESTAMP ELSE NULL END,updated_by=?,updated_at=CURRENT_TIMESTAMP WHERE id=?`,
        status, result, feedback.trim(), status, input.user.id, interviewId);
        // Completion and readiness are separate: never approve placement here.
        await db.execute(`UPDATE placement_profiles SET revision=revision+1,updated_at=CURRENT_TIMESTAMP::text,
          readiness=CASE WHEN readiness='Ready for placement' THEN 'Not ready' ELSE readiness END,ready_at=NULL WHERE enrolment_id=?`, enrolmentId);
        await repository.notifyUser(enrolment.student_id, enrolmentId, `${enrolment.course} mock interview: ${status}${result ? ` (${result})` : ''}. ${feedback.trim()}`);
        const profile = await repository.profile(enrolmentId);
        await recordAudit(input.user, `Mock interview ${status.toLowerCase()}`, 'placement_profile', profile.id, { label: `${enrolment.student} · ${enrolment.course}` });
        return { ok: true };
    });
}
