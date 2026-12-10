// @ts-nocheck
import { requireCompletionPayment } from '../placements/fee-clearance.js';
import * as repository from './learning.repository.js';
import { randomUUID } from 'node:crypto';
import { transaction } from '../../database/db.js';
import { allowed } from '../../middleware/access.js';
import { recordAudit } from '../audit/audit.service.js';
import { fail, id, text, day, attachments } from './learning.validation.js';
import {canUseMessages} from './learning.permissions.js';
import { trainingSchedule, assertTrainerAvailable } from '../batches/trainer-schedule.js';
import { findTrainer } from '../batches/batches.repository.js';
import { batchTiming } from '../batches/batches.service.js';

function messageAccess(user) {
    if(!canUseMessages(user))fail(403,'Messaging is available only to trainers and students.');
}

const isAdmin = (u) => u.role === 'admin' && allowed(u, 'team', true);
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
async function task(value, user) {
    const row = (await repository.findTask(id(value)));
    if (!row || !allowed(user, 'learning') || (!isAdmin(user) && row.student_id !== user.id && row.trainer_id !== user.id))
        fail(404, 'Assignment not found.');
    return row;
}
function trainer(row, user) {
    if (row.enrolment_status === 'Transferred') fail(409, 'This enrolment was transferred. Its assignments are read only.');
    if (!isAdmin(user) && row.trainer_id !== user.id)
    fail(403, 'Only the assigned trainer can review this task.'); }
function student(row, user) {
    if (row.enrolment_status === 'Transferred') fail(409, 'This enrolment was transferred. Its assignments are read only.');
    if (user.role !== 'student' || row.student_id !== user.id)
    fail(403, 'Only the assigned student can submit this task.'); }
function revision(row, value) { if (row.revision !== id(value))
    fail(409, 'This task has changed. Reopen it to see the latest version.'); }
async function event(rowId, user, kind) { (await repository.insertEvent(rowId, user.id, kind)); await recordAudit(user, `Learning task ${kind.toLowerCase()}`, 'learning_task', rowId, { label: `Assignment #${rowId}` }); }
async function update(row, status, user, kind) { (await repository.updateTaskStatus(status, row.id)); await event(row.id, user, kind); }
export async function learningWorkspace(user) {
    if (!allowed(user, 'learning'))
        return { tasks: [], events: [], roster: [], trainers: [], messages: [], canManage: false };
    const scope = isAdmin(user) ? '' : user.role === 'student' ? 'WHERE t.student_id=?' : 'WHERE t.trainer_id=?', args = isAdmin(user) ? [] : [user.id];
    const tasks = (await repository.listTasks(scope, ...args));
    const events = (await repository.listEvents(scope, ...args));
    const roster = user.role === 'student' ? [] : (await repository.listRoster(isAdmin(user), ...args));
    const trainers = isAdmin(user) ? (await repository.listTrainers()) : [];
    const messages = canUseMessages(user) ? await repository.listMessages(user.id, user.role === 'student', false) : [];
    return { tasks, events, roster, trainers, messages, canManage: isAdmin(user) };
}
export async function sendMessage(input) {
    messageAccess(input.user);
    if (input.user.role !== 'counsellor' || input.user.access_profile !== 'trainer')
        fail(403, 'Only trainers can send student messages.');
    const recipientScope=input.body.recipient_scope??'student';
    if(!['student','batch','all'].includes(recipientScope))fail(400,'Choose a valid recipient group.');
    const enrolmentId = recipientScope==='all'?null:id(input.body.enrolment_id);
    const subject = text(input.body.subject, 'a message subject', 150);
    const body = text(input.body.body, 'a message', 5000);
    const messageType = input.body.message_type ?? 'Notes';
    if (!['Notes', 'Announcement', 'Leave notice'].includes(messageType)) fail(400, 'Choose a valid message type.');
    if(recipientScope!=='student'&&messageType!=='Announcement')fail(400,'Batch and group recipients are available only for announcements.');
    let leaveFrom = null, leaveTo = null;
    if (messageType === 'Leave notice') {
        leaveFrom = day(input.body.leave_from);
        leaveTo = day(input.body.leave_to);
        if (leaveTo < leaveFrom) fail(400, 'Leave end date must be on or after the start date.');
    } else if (input.body.leave_from || input.body.leave_to) {
        fail(400, 'Leave dates apply only to a leave notice.');
    }
    const files = attachments(input.body.files, /[.](pdf|doc|docx)$/i).map(file => {
        const signature = file.content.subarray(0, 8).toString('hex');
        const valid = /[.]pdf$/i.test(file.name) ? file.content.subarray(0, 5).toString() === '%PDF-'
            : /[.]docx$/i.test(file.name) ? signature.startsWith('504b0304') : signature === 'd0cf11e0a1b11ae1';
        if (!valid) fail(400, 'The attachment content must match its PDF or Word file extension.');
        return {...file, id:randomUUID()};
    });
    const messageId = randomUUID();
    if(recipientScope!=='student') {
        const sent=await repository.sendAnnouncement(messageId,input.user.id,isAdmin(input.user),recipientScope,enrolmentId,subject,body,files);
        if(!sent.length)fail(409,'Choose a group with 1 to 100 active student enrolments assigned to you.');
        return {id:sent[0].id,count:sent.length};
    }
    const sent = await repository.sendMessage(messageId, enrolmentId, input.user.id, isAdmin(input.user), subject, body, messageType, leaveFrom, leaveTo, files);
    if (!sent.length) fail(404, 'An active student assigned to you was not found.');
    return { id: messageId, count:1 };
}
export async function downloadMessageFile(input) {
    messageAccess(input.user);
    const fileId = text(input.params.id, 'an attachment ID', 36);
    const file = await repository.findMessageFile(fileId);
    if (!file || (file.sender_id !== input.user.id && file.student_id !== input.user.id))
        fail(404, 'Attachment not found.');
    return {name:file.name, content:Buffer.from(file.content)};
}
export async function readMessage(input) {
    messageAccess(input.user);
    if (input.user.role !== 'student') fail(403, 'Only the recipient can mark a message as read.');
    const messageId = text(input.params.id, 'a message ID', 36);
    const rows = await repository.markMessageRead(messageId, input.user.id);
    if (!rows.length) fail(404, 'Message not found.');
    return { ok: true, read_at:rows[0].read_at };
}
export async function messageNotifications(input) {
    messageAccess(input.user);
    const rows=await repository.listNotifications(input.user.id);
    return {rows,total:rows.length?Number(rows[0].total):0};
}
export async function acknowledgeMessage(input) {
    messageAccess(input.user);
    const messageId=text(input.params.id,'a message ID',36);
    const rows=await repository.acknowledgeReceipt(messageId,input.user.id);
    if(!rows.length)fail(404,'Read notification not found.');
    return {ok:true};
}
export async function getMessage(input) {
    messageAccess(input.user);
    const messageId=text(input.params.id,'a message ID',36);
    const message=await repository.findMessage(messageId);
    if(!message||(message.sender_id!==input.user.id&&message.student_id!==input.user.id))
        fail(404,'Message not found.');
    return {...message,replies:await repository.listReplies(messageId)};
}
export async function markNotification(input) {
    messageAccess(input.user);
    const key=text(input.body.key,'a notification key',80);
    const separator=key.indexOf(':');
    const kind=key.slice(0,separator),notificationId=key.slice(separator+1);
    if(!['message','seen','reply'].includes(kind)||!notificationId)fail(400,'Invalid notification key.');
    const rows=await repository.markNotificationRead(kind,notificationId,input.user.id);
    if(!rows.length)fail(404,'Notification not found.');
    return {ok:true};
}
export async function replyToMessage(input) {
    messageAccess(input.user);
    const messageId=text(input.params.id,'a message ID',36);
    const body=text(input.body.body,'a reply',5000);
    const replyId=randomUUID();
    const rows=await repository.insertReply(replyId,messageId,input.user.id,body);
    if(!rows.length)fail(404,'An active conversation belonging to you was not found.');
    return {id:replyId};
}
export async function clearReplyNotifications(input) {
    messageAccess(input.user);
    await getMessage(input);
    await repository.clearConversationAlerts(input.params.id,input.user.id);
    return {ok:true};
}
export async function messageList(input) {
    messageAccess(input.user);
    return repository.listMessages(input.user.id,input.user.role==='student',false);
}
export async function getWorkspace(input) { return await learningWorkspace(input.user); }
export async function updateStudentProgress(input) {
    if(input.user.role!=='counsellor'||input.user.access_profile!=='trainer')fail(403,'Only the assigned trainer can update learning progress here.');
    const enrolmentId=id(input.params.id),body=input.body;
    if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>key!=='progress'))fail(400,'Submit only the learning progress field.');
    const progress=Number(body.progress);
    if(!['string','number'].includes(typeof body.progress)||String(body.progress).trim()===''||!Number.isInteger(progress)||progress<0||progress>100)
        fail(400,'Learning progress must be a whole number from 0 to 100.');
    await transaction(async()=>{
        const before=await repository.findAssignedEnrolment(enrolmentId,input.user.id);
        if(!before)fail(404,'Assigned enrolment not found.');
        if(progress===100)await requireCompletionPayment(enrolmentId);
        const rows=await repository.updateAssignedProgress(progress,enrolmentId,input.user.id);
        if(!rows.length)fail(404,'Assigned enrolment not found.');
        await recordAudit(input.user,'Learning progress updated','enrolment',enrolmentId,{before});
    });
    return {ok:true};
}
export async function assignTrainer(input) {
    if (!isAdmin(input.user))
        fail(403, 'Administrator access is required to assign trainers.');
    const enrolmentId = id(input.params.id), trainerId = id(input.body.trainer_id);
    await transaction(async () => {
        if (!await findTrainer(trainerId, true)) fail(400, 'Choose an active trainer.');
        const enrolment = await repository.findEnrolment(enrolmentId, true);
        if (!enrolment) fail(404, 'Enrolment not found.');
        if (!enrolment.active || enrolment.enrolment_status !== 'Active') fail(409, 'Only active student enrolments can have their trainer changed.');
        if (enrolment.batch_id) fail(409, 'Manage this enrolment trainer and timetable from Batches.');
        const schedule = trainingSchedule(input.body);
        await assertTrainerAvailable(trainerId, schedule, 0, enrolmentId);
        const result = await repository.updateTrainer(trainerId, batchTiming(schedule), schedule.class_days, schedule.start_time, schedule.end_time, enrolmentId);
        if (!result.changes) fail(409, 'The enrolment changed. Refresh and try again.');
        await recordAudit(input.user, 'Trainer assigned', 'enrolment', enrolmentId, { before: enrolment, after: { trainer_id: trainerId, ...schedule } });
    });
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
    const files = attachments(b.files);
    const taskId = await transaction(async () => {
        const result = await repository.insertTask(enrolment.id, enrolment.student_id, enrolment.trainer_id, title, instructions, assigned, due, priority);
        const n = Number(result.id);
        for (const file of files)
            await repository.insertTaskFile(n, file.name, file.content.length, file.content);
        await event(n, input.user, 'Assigned');
        return n;
    });
    return { id: taskId };
}
export async function getTask(input) {
    const row = await task(input.params.id, input.user);
    const submissions = await Promise.all((await repository.listSubmissions(row.id))
        .map(async s => ({ ...s, files: await repository.listSubmissionFiles(s.id) })));
    return { task: row, files: await repository.listTaskFiles(row.id), submissions, events: (await repository.listTaskEvents(row.id)) };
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

export async function downloadTaskFile(input) {
    const file = await repository.findTaskFile(id(input.params.id));
    if (!file) fail(404, 'Attachment not found.');
    await task(file.task_id, input.user);
    return { name: file.name, content: Buffer.from(file.content) };
}
