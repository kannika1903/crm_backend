// @ts-nocheck
import { db, transaction } from '../../database/db.js';
import { allowed } from '../../middleware/access.js';
import { integer, str, date, fail } from '../../shared/validation.js';
import { findBatch } from '../batches/batches.repository.js';
import { recordAudit } from '../audit/audit.service.js';
import * as repository from './delivery.repository.js';

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const admin = user => user.role === 'admin' && allowed(user, 'delivery', true);
export function addDays(value, days) { return new Date(Date.parse(value + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10); }
export function deliveryMetrics(row) {
    const total = Number(row.total_topics || 0), delivered = Number(row.delivered_topics || 0);
    const completed = row.delivery_status === 'Completed';
    return { ...row, total_topics: total, delivered_topics: delivered, pending_topics: Math.max(0, total - delivered),
        reported_progress: total ? Math.round(delivered / total * 100) : 0,
        completion_label: !completed ? row.delivery_status || 'Not planned' : row.completion_date < row.planned_end ? 'Completed early' : row.completion_date === row.planned_end ? 'Completed on time' : 'Completed late',
        actual_weeks: completed ? Math.ceil((Date.parse(row.completion_date) - Date.parse(row.planned_start) + 86400000) / (7 * 86400000)) : null,
        time_saved_days: completed ? Math.max(0, Math.round((Date.parse(row.planned_end) - Date.parse(row.completion_date)) / 86400000)) : null };
}
function access(user) { if (!allowed(user, 'delivery')) fail(403, 'Course delivery access is not permitted.'); }
async function batchAccess(input, lock = false) {
    access(input.user);
    if (input.user.role === 'student') fail(403, 'Students can view their course delivery summary only.');
    const batch = await findBatch(integer(input.params.id, 'Batch'), lock);
    if (!batch || (!admin(input.user) && (input.user.access_profile !== 'trainer' || batch.trainer_id !== input.user.id))) fail(404, 'Batch not found.');
    return batch;
}
function version(value, current) { if (!Number.isInteger(Number(value)) || Number(value) !== current) fail(409, 'This delivery record changed. Refresh and try again.'); }
function writable(plan, batch) {
    if (!plan) fail(409, 'Ask an administrator to prepare the teaching plan first.');
    if (plan.status === 'Completed') fail(409, 'Approved course delivery is read only.');
    if (plan.status === 'Awaiting approval') fail(409, 'Completion is awaiting admin approval.');
    if (batch.status !== 'Active') fail(409, 'Only active batches can record teaching delivery.');
}
export async function list(input) {
    access(input.user);
    return { rows: (await repository.summaries(admin(input.user) ? 'admin' : input.user.role === 'student' ? 'student' : 'trainer', input.user.id)).map(deliveryMetrics) };
}
export async function detail(input) {
    const batch = await batchAccess(input);
    const course = await repository.courseDuration(batch.course_id);
    const duration = course?.duration || '';
    const match = duration.trim().match(/^(\d+)\s*(?:weeks?|wks?)$/i);
    const weeks = match ? Number(match[1]) : 0;
    return { batch, course_duration: duration, suggested_weeks: weeks >= 1 && weeks <= 52 ? weeks : null,
        plan: await repository.plan(batch.id) || null, topics: await repository.topics(batch.id), reports: await repository.reports(batch.id) };
}
export async function savePlan(input) {
    if (!admin(input.user)) fail(403, 'Only administrators can prepare teaching plans.');
    const weeks = integer(input.body.planned_weeks, 'Planned weeks', 1, 52);
    const raw = input.body.topics;
    if (!Array.isArray(raw) || !raw.length || raw.length > 156) fail(400, 'Enter between 1 and 156 planned topics.');
    const topics = raw.map(row => ({ week: integer(row?.week, 'Topic week', 1, weeks), title: str(row?.title, 'Topic title', 150) }));
    if (new Set(topics.map(row => row.week)).size !== weeks) fail(400, 'Every planned week must have at least one topic.');
    if (new Set(topics.map(row => row.week + ':' + row.title.toLowerCase())).size !== topics.length) fail(400, 'A topic appears twice in the same week.');
    return transaction(async () => {
        const batch = await batchAccess(input, true), before = await repository.plan(batch.id);
        if (batch.status !== 'Active') fail(409, 'Prepare plans for active batches only.');
        if (before) {
            writable(before, batch); version(input.body.revision, before.revision);
            if ((await repository.reports(batch.id)).length) fail(409, 'The plan is locked after reporting begins. Teaching updates must reference the original topics.');
            await db.execute('DELETE FROM delivery_topics WHERE batch_id=?', batch.id);
            await db.execute('UPDATE delivery_plans SET planned_weeks=?,planned_start=?,planned_end=?,revision=revision+1 WHERE batch_id=?', weeks, batch.start_date, addDays(batch.start_date, weeks * 7 - 1), batch.id);
        } else {
            if (Number(input.body.revision || 0) !== 0) fail(409, 'Refresh the teaching plan.');
            await db.execute('INSERT INTO delivery_plans (batch_id,planned_weeks,planned_start,planned_end,created_by) VALUES (?,?,?,?,?)', batch.id, weeks, batch.start_date, addDays(batch.start_date, weeks * 7 - 1), input.user.id);
        }
        for (const topic of topics) await db.execute('INSERT INTO delivery_topics (batch_id,week_number,title) VALUES (?,?,?)', batch.id, topic.week, topic.title);
        await recordAudit(input.user, 'Teaching plan saved', 'batch', batch.id, { before, label: batch.name });
        return { ok: true };
    });
}
export async function submitReport(input) {
    if (input.user.access_profile !== 'trainer' || !allowed(input.user, 'delivery', true)) fail(403, 'Only the assigned trainer can submit weekly reports.');
    const week = integer(input.body.week_number, 'Reporting week', 1, 52), classes = integer(input.body.classes_count, 'Classes conducted', 0, 100);
    const notes = str(input.body.notes, 'Weekly report notes', 3000);
    if (!Array.isArray(input.body.topic_ids)) fail(400, 'Select the delivered topics.');
    const ids = input.body.topic_ids.map(value => integer(value, 'Topic'));
    if (new Set(ids).size !== ids.length || ids.length > 156) fail(400, 'Select each topic once.');
    return transaction(async () => {
        const batch = await batchAccess(input, true), plan = await repository.plan(batch.id);
        writable(plan, batch);
        if (week > plan.planned_weeks || addDays(plan.planned_start, (week - 1) * 7) > today()) fail(400, 'Choose a reporting week that has started within the plan.');
        const before = await repository.report(batch.id, week), topics = await repository.topics(batch.id);
        version(input.body.revision ?? 0, before?.revision ?? 0);
        for (const id of ids) {
            const topic = topics.find(row => row.id === id);
            if (!topic || (topic.report_id && topic.report_id !== before?.id)) fail(409, 'A selected topic is unavailable or was already reported in another week.');
        }
        let reportId = before?.id;
        if (before) {
            await db.execute('DELETE FROM delivery_report_topics WHERE report_id=?', reportId);
            await db.execute('UPDATE delivery_reports SET classes_count=?,notes=?,trainer_id=?,trainer_name=?,revision=revision+1,submitted_at=CURRENT_TIMESTAMP::text WHERE id=?', classes, notes, input.user.id, input.user.name, reportId);
        } else reportId = Number((await db.execute('INSERT INTO delivery_reports (batch_id,week_number,classes_count,notes,trainer_id,trainer_name) VALUES (?,?,?,?,?,?)', batch.id, week, classes, notes, input.user.id, input.user.name)).id);
        for (const id of ids) await db.execute('INSERT INTO delivery_report_topics (topic_id,report_id) VALUES (?,?)', id, reportId);
        await db.execute('UPDATE delivery_plans SET revision=revision+1 WHERE batch_id=?', batch.id);
        await recordAudit(input.user, 'Weekly teaching report submitted', 'batch', batch.id, { before, after: { week_number: week, classes_count: classes, notes, topic_ids: ids }, label: batch.name });
        return { ok: true };
    });
}
export async function requestCompletion(input) {
    if (input.user.access_profile !== 'trainer' || !allowed(input.user, 'delivery', true)) fail(403, 'Only the assigned trainer can request completion.');
    const completedOn = date(input.body.completion_date, 'Actual completion date'), notes = str(input.body.notes, 'Completion notes', 3000);
    return transaction(async () => {
        const batch = await batchAccess(input, true), plan = await repository.plan(batch.id);
        writable(plan, batch); version(input.body.revision, plan.revision);
        const topics = await repository.topics(batch.id), reports = await repository.reports(batch.id);
        if (!topics.length || topics.some(row => !row.report_id) || !reports.length) fail(409, 'Report all planned topics delivered before requesting completion.');
        const latestWeek = Math.max(...reports.map(row => row.week_number));
        if (completedOn < plan.planned_start || completedOn > today() || completedOn < addDays(plan.planned_start, (latestWeek - 1) * 7)) fail(400, 'Completion must be an actual date within the teaching period, on or after the latest reporting week started.');
        await db.execute("UPDATE delivery_plans SET status='Awaiting approval',completion_date=?,request_notes=?,requested_by=?,requested_name=?,requested_at=CURRENT_TIMESTAMP::text,revision=revision+1 WHERE batch_id=?", completedOn, notes, input.user.id, input.user.name, batch.id);
        await recordAudit(input.user, 'Course delivery completion requested', 'batch', batch.id, { before: batch, label: batch.name });
        return { ok: true };
    });
}
export async function reviewCompletion(input) {
    if (!admin(input.user)) fail(403, 'Only administrators can review final completion.');
    if (!['approve', 'correction'].includes(input.body.decision)) fail(400, 'Choose approve or request correction.');
    const notes = str(input.body.notes, 'Review notes', 3000);
    return transaction(async () => {
        const batch = await batchAccess(input, true), plan = await repository.plan(batch.id);
        if (!plan || plan.status !== 'Awaiting approval') fail(409, 'There is no pending completion request.');
        version(input.body.revision, plan.revision);
        const topics = await repository.topics(batch.id);
        if (input.body.decision === 'approve' && (!topics.length || topics.some(row => !row.report_id))) fail(409, 'All planned teaching must be delivered before approval.');
        const status = input.body.decision === 'approve' ? 'Completed' : 'Changes requested';
        await db.execute('UPDATE delivery_plans SET status=?,review_notes=?,reviewed_by=?,reviewed_name=?,reviewed_at=CURRENT_TIMESTAMP::text,revision=revision+1 WHERE batch_id=?', status, notes, input.user.id, input.user.name, batch.id);
        if (status === 'Completed') await db.execute("UPDATE batches SET status='Completed' WHERE id=?", batch.id);
        await recordAudit(input.user, status === 'Completed' ? 'Course delivery completion approved' : 'Course delivery corrections requested', 'batch', batch.id, { before: batch, label: batch.name });
        return { ok: true };
    });
}
