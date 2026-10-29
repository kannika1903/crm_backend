// @ts-nocheck
import * as repository from './learning.repository.js';
import { transaction } from '../../database/db.js';
import { allowed } from '../../middleware/access.js';
import { recordAudit } from '../audit/audit.service.js';
import { fail, id, text, day, attachments } from './learning.validation.js';

const isAdmin = (u) => u.role === 'admin' && allowed(u, 'team', true);
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
async function task(value, user) {
    const row = (await repository.findTask(id(value)));
    if (!row || !allowed(user, 'learning') || (!isAdmin(user) && row.student_id !== user.id && row.trainer_id !== user.id))
        fail(404, 'Assignment not found.');
    return row;
}
function trainer(row, user) { if (!isAdmin(user) && row.trainer_id !== user.id)
    fail(403, 'Only the assigned trainer can review this task.'); }
function student(row, user) { if (user.role !== 'student' || row.student_id !== user.id)
    fail(403, 'Only the assigned student can submit this task.'); }
function revision(row, value) { if (row.revision !== id(value))
    fail(409, 'This task has changed. Reopen it to see the latest version.'); }
async function event(rowId, user, kind) { (await repository.insertEvent(rowId, user.id, kind)); await recordAudit(user, `Learning task ${kind.toLowerCase()}`, 'learning_task', rowId, { label: `Assignment #${rowId}` }); }
async function update(row, status, user, kind) { (await repository.updateTaskStatus(status, row.id)); await event(row.id, user, kind); }
export async function learningWorkspace(user) {
    if (!allowed(user, 'learning'))
        return { tasks: [], events: [], roster: [], trainers: [], canManage: false };
    const scope = isAdmin(user) ? '' : user.role === 'student' ? 'WHERE t.student_id=?' : 'WHERE t.trainer_id=?', args = isAdmin(user) ? [] : [user.id];
    const tasks = (await repository.listTasks(scope, ...args));
    const events = (await repository.listEvents(scope, ...args));
    const roster = user.role === 'student' ? [] : (await repository.listRoster(isAdmin(user), ...args));
    const trainers = isAdmin(user) ? (await repository.listTrainers()) : [];
    return { tasks, events, roster, trainers, canManage: isAdmin(user) };
}
export async function getWorkspace(input) { return await learningWorkspace(input.user); }
export async function assignTrainer(input) {
    if (!isAdmin(input.user))
        fail(403, 'Administrator access is required to assign trainers.');
    const enrolmentId = id(input.params.id), trainerId = id(input.body.trainer_id);
    if (!(await repository.findEnrolment(enrolmentId)))
        fail(404, 'Enrolment not found.');
    if (!(await repository.findAssignableTrainer(trainerId)))
        fail(400, 'Choose an active trainer.');
    await transaction(async () => { (await repository.updateTrainer(trainerId, enrolmentId)); await recordAudit(input.user, 'Trainer assigned', 'enrolment', enrolmentId); });
    return { ok: true };
}
export async function createTask(input) {
    if (input.user.role === 'student')
        fail(403, 'Only trainers can assign work.');
    const b = input.body, enrolment = (await repository.findStudentEnrolment(id(b.enrolment_id)));
    if (!enrolment || !enrolment.active || (!isAdmin(input.user) && enrolment.trainer_id !== input.user.id))
        fail(404, 'Assigned enrolment not found.');
    if (!enrolment.trainer_id || !(await repository.findActiveTrainer(enrolment.trainer_id)))
        fail(400, 'Assign an active trainer to this enrolment first.');
    const title = text(b.title, 'a task title', 150), instructions = text(b.instructions, 'task instructions', 5000), assigned = day(b.assigned_on ?? today()), due = day(b.due_date);
    if (assigned > today())
        fail(400, 'Assignment date cannot be in the future.');
    if (due < assigned)
        fail(400, 'Due date cannot be before the assignment date.');
    const priority = b.priority ?? 'Normal';
    if (!['Normal', 'High', 'Low'].includes(priority))
        fail(400, 'Choose a valid priority.');
    const taskId = await transaction(async () => { const result = (await repository.insertTask(enrolment.id, enrolment.student_id, enrolment.trainer_id, title, instructions, assigned, due, priority)); const n = Number(result.id); await event(n, input.user, 'Assigned'); return n; });
    return { id: taskId };
}
export async function getTask(input) {
    const row = await task(input.params.id, input.user);
    const submissions = await Promise.all((await repository.listSubmissions(row.id))
        .map(async s => ({ ...s, files: await repository.listSubmissionFiles(s.id) })));
    return { task: row, submissions, events: (await repository.listTaskEvents(row.id)) };
}
export async function startTask(input) {
    const row = await task(input.params.id, input.user);
    student(row, input.user);
    revision(row, input.body.revision);
    if (row.status !== 'Assigned')
        fail(409, 'Only an assigned task can be started.');
    await transaction(async () => await update(row, 'In progress', input.user, 'Started'));
    return { ok: true };
}
export async function submitTask(input) {
    const row = await task(input.params.id, input.user);
    student(row, input.user);
    revision(row, input.body.revision);
    if (!['Assigned', 'In progress', 'Changes requested'].includes(row.status))
        fail(409, 'This task is not open for submission.');
    const body = text(input.body.body ?? '', 'your response', 10000, false), url = text(input.body.url ?? '', 'a submission link', 1000, false), files = attachments(input.body.files);
    if (url) {
        try {
            const u = new URL(url);
            if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password)
                throw Error();
        }
        catch {
            fail(400, 'Use an HTTP or HTTPS submission link.');
        }
    }
    if (!body && !url && !files.length)
        fail(400, 'Add a written response, a link, or a file.');
    await transaction(async () => {
        const count = Number((await repository.countSubmissions(row.id)).n);
        const submissionId = Number((await repository.insertSubmission(row.id, count + 1, body, url)).id);
        for (const file of files)
            (await repository.insertFile(submissionId, file.name, file.content.length, file.content));
        await update(row, 'Submitted', input.user, 'Submitted');
    });
    return { ok: true };
}
export async function reviewTask(input) {
    const row = await task(input.params.id, input.user);
    trainer(row, input.user);
    revision(row, input.body.revision);
    if (row.status !== 'Submitted')
        fail(409, 'Only submitted work can be reviewed.');
    const decision = input.body.decision;
    if (!['Approved', 'Changes requested'].includes(decision))
        fail(400, 'Choose Approve or Request changes.');
    const feedback = text(input.body.feedback ?? '', 'review feedback', 5000, decision === 'Changes requested');
    const score = input.body.score === '' || input.body.score === undefined || input.body.score === null ? null : Number(input.body.score);
    if (score !== null && (!['string', 'number'].includes(typeof input.body.score) || !Number.isInteger(score) || score < 0 || score > 100 || decision !== 'Approved'))
        fail(400, 'Scores must be whole numbers from 0 to 100 for approved work.');
    const submission = (await repository.findPendingSubmission(row.id, 'Pending'));
    if (!submission)
        fail(409, 'No pending submission found.');
    await transaction(async () => { (await repository.updateSubmissionReview(decision, feedback, score, input.user.id, submission.id)); await update(row, decision === 'Approved' ? 'Completed' : 'Changes requested', input.user, decision === 'Approved' ? 'Completed' : 'Changes requested'); });
    return { ok: true };
}
export async function cancelTask(input) {
    const row = await task(input.params.id, input.user);
    trainer(row, input.user);
    revision(row, input.body.revision);
    if (['Completed', 'Cancelled', 'Submitted'].includes(row.status))
        fail(409, 'Completed, cancelled, or submitted work cannot be cancelled.');
    await transaction(async () => await update(row, 'Cancelled', input.user, 'Cancelled'));
    return { ok: true };
}
export async function downloadFile(input) {
    const file = (await repository.findFile(id(input.params.id)));
    if (!file)
        fail(404, 'Attachment not found.');
    await task(file.task_id, input.user);
    return { name: file.name, content: Buffer.from(file.content) };
}
