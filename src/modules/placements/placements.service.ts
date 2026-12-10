// @ts-nocheck
import { feeClearance, notifyFeeClearance, requireCompletionPayment } from './fee-clearance.js';
import { requireOpenPlacement } from './placements.validation.js';
import * as repository from './placements.repository.js';
import { transaction } from '../../database/db.js';
import { allowed } from '../../middleware/access.js';
import { integer, choice, fail } from '../../shared/validation.js';
import { attachments } from '../learning/learning.validation.js';
import { recordAudit } from '../audit/audit.service.js';

const reviewer = user => allowed(user, 'placements', true) && user.role === 'admin';
function text(value, label, max) {
    if (typeof value !== 'string' || value.length > max) fail(400, `${label} must be at most ${max} characters.`);
    return value.trim();
}
function link(value, label) {
    const result = text(value ?? '', label, 500);
    if (result) {
        let url;
        try { url = new URL(result); } catch { fail(400, `${label} must be a valid HTTPS link.`); }
        if (url.protocol !== 'https:' || url.username || url.password) fail(400, `${label} must be a valid HTTPS link.`);
    }
    return result;
}
async function accessible(input, lock = false) {
    if (!allowed(input.user, 'placements')) fail(403, 'Placement access is not permitted.');
    const row = await repository.enrolment(integer(input.params.id, 'Enrolment'), lock);
    if (!row || (!reviewer(input.user) && (input.user.role === 'student' ? row.student_id !== input.user.id : input.user.access_profile !== 'trainer' || row.trainer_id !== input.user.id))) fail(404, 'Placement profile not found.');
    return row;
}
export async function listProfiles(user) {
    return allowed(user, 'placements') ? repository.list(user) : [];
}
export async function placementNotifications(user) {
    return allowed(user, 'placements') ? repository.notifications(user.id) : [];
}
export async function getProfile(input) {
    const enrolment = await accessible(input);
    const profile = await repository.profile(enrolment.id) ?? { enrolment_id: enrolment.id, revision: 0, readiness: 'Draft', skills: '', resume_name: '', project_url: '', project_status: 'Not submitted', assessment_result: 'Pending', mock_result: 'Not conducted' };
    const interviews = await repository.interviews(enrolment.id);
    // Legacy manually entered results are not evidence of an attended interview.
    profile.mock_result = interviews[0]?.status === 'Completed' ? interviews[0].result : 'Not conducted';
    profile.mock_link = interviews[0]?.meeting_url || '';
    return { enrolment, profile, interviews, ...(input.user.access_profile === 'trainer' ? {} : { fee_clearance: await feeClearance(enrolment.id) }) };
}
async function editable(input, kind, callback) {
    return transaction(async () => {
        const enrolment = await accessible(input, true);
        requireOpenPlacement(enrolment);
        if (enrolment.enrolment_status !== 'Active') fail(409, 'Transferred enrolments are read only.');
        if (enrolment.student_active === 0) fail(409, 'Placement changes require an active student account.');
        const before = await repository.profile(enrolment.id);
        if (integer(input.body.revision, 'Profile revision', 0) !== (before?.revision ?? 0)) fail(409, 'This profile changed. Reopen it before saving.');
        if (!before) await repository.ensureProfile(enrolment.id);
        const current = before ?? await repository.profile(enrolment.id);
        await callback(enrolment, current);
        const after = await repository.profile(enrolment.id);
        await recordAudit(input.user, kind, 'placement_profile', after.id, { before, after, label: `${enrolment.student} · ${enrolment.course}` });
        return { ok: true };
    });
}
export async function saveStudent(input) {
    if (input.user.role !== 'student') fail(403, 'Only the student can submit their resume and skills.');
    const skills = text(input.body.skills, 'Skills', 2000);
    const project = link(input.body.project_url, 'Project link');
    const action = choice(input.body.action, ['draft', 'submit'], 'profile action');
    const files = attachments(input.body.resume, /[.]pdf$/i);
    if (files.length > 1 || files.some(file => file.content.length > 5 * 1024 * 1024 || file.content.subarray(0, 5).toString() !== '%PDF-')) fail(400, 'Upload one valid PDF resume, maximum 5 MB.');
    return editable(input, action === 'submit' ? 'Placement profile submitted' : 'Placement profile draft saved', async (enrolment, profile) => {
        if (action === 'submit' && project !== profile.project_url) fail(400, 'Save the changed project link as a draft and ask your trainer to review it before submitting.');
        if (action === 'submit' && (!skills || (!files.length && !profile.resume_name) || !profile.training_confirmed_at || enrolment.progress < 100)) fail(400, 'Submit after training is confirmed complete, with skills and a PDF resume.');
        // A changed student profile always needs another review, even if previously Ready.
        await repository.saveStudent(enrolment.id, skills, project, action === 'submit' ? 'Awaiting review' : 'Draft', files[0]);
        if (project !== profile.project_url && enrolment.trainer_id) await repository.notifyUser(enrolment.trainer_id, enrolment.id, `${enrolment.student} updated their ${enrolment.course} online project link. Review it before confirming completion.`);
        if (profile.readiness === 'Ready for placement') await repository.notifyReviewers(enrolment.id, `${enrolment.student} updated their profile. Previous readiness approval has been withdrawn.`);
        if (action === 'submit') await repository.notifyReviewers(enrolment.id, `${enrolment.student} submitted ${enrolment.course} placement profile for review.`);
    });
}
export async function saveTraining(input) {
    if (input.user.access_profile !== 'trainer') fail(403, 'Only the assigned trainer can record training results.');
    const project = choice(input.body.project_status, ['Not submitted', 'Changes required', 'Approved'], 'project status');
    const result = choice(input.body.assessment_result, ['Pending', 'Passed', 'Needs improvement'], 'assessment result');
    const score = input.body.assessment_score === '' || input.body.assessment_score == null ? null : integer(input.body.assessment_score, 'Assessment score', 0, 100);
    const notes = text(input.body.training_notes, 'Training feedback', 3000);
    const confirm = choice(input.body.confirmed, ['yes', 'no'], 'training confirmation') === 'yes';
    return editable(input, 'Placement training results updated', async (enrolment) => {
        if (confirm && (enrolment.progress < 100 || project !== 'Approved' || result !== 'Passed' || score === null)) fail(400, 'Confirm only after 100% course progress, approved project and a passed assessment with a score.');
        if (confirm) await requireCompletionPayment(enrolment.id);
        await repository.saveTraining(enrolment.id, project, result, score, notes, confirm ? input.user.id : null);
        await repository.notifyUser(enrolment.student_id, enrolment.id, `Training results updated for ${enrolment.course}. ${confirm ? 'You can submit your placement profile.' : 'Check trainer feedback before submitting.'}`);
    });
}
export async function saveReview(input) {
    if (!reviewer(input.user)) fail(403, 'Only placement staff or an administrator can review readiness.');
    const readiness = choice(input.body.readiness, ['Changes required', 'Not ready', 'Ready for placement'], 'readiness status');

    const notes = text(input.body.review_notes, 'Review feedback', 3000);
    if (!notes) fail(400, 'Explain the review result and any required changes.');
    return editable(input, 'Placement readiness reviewed', async (enrolment, profile) => {
        const interviews = await repository.interviews(enrolment.id);
        const latest = interviews[0];
        // Readiness never accepts a result or meeting link supplied by this form.
        const mock = latest?.status === 'Completed' ? latest.result : 'Not conducted';
        if (readiness === 'Ready for placement' && (!['Awaiting review', 'Ready for placement'].includes(profile.readiness) || !profile.resume_name || !profile.skills || !profile.training_confirmed_at || enrolment.progress < 100 || profile.project_status !== 'Approved' || profile.assessment_result !== 'Passed' || mock !== 'Passed')) fail(400, 'Ready requires a submitted profile, resume, skills, confirmed training, approved project, passed assessment and passed mock interview.');
        if (readiness === 'Ready for placement' && profile.readiness !== readiness) await notifyFeeClearance(enrolment.student_id, enrolment.id, enrolment.course);
        await repository.saveReview(enrolment.id, readiness, mock, latest?.meeting_url || '', notes, input.user.id);
        await repository.notifyUser(enrolment.student_id, enrolment.id, `${enrolment.course} placement review: ${readiness}. ${notes}`);
    });
}
export async function downloadResume(input) {
    const enrolment = await accessible(input);
    const file = await repository.resume(enrolment.id);
    if (!file?.content) fail(404, 'No resume has been uploaded.');
    return file!;
}
export async function readNotification(input) {
    await repository.readNotification(integer(input.body.id, 'Notification'), input.user.id);
    return { ok: true };
}
