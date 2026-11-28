// @ts-nocheck
import * as repository from './audit.repository.js';

import { HttpError } from '../../shared/validation.js';
const fields = {
    placement_job: ['company','title','skills','location','work_mode','deadline','status'],
    placement_application: ['job_id','enrolment_id','status','joined_on'],
    recorded_demo: ['lead_id', 'recording_title', 'recording_url', 'status', 'sent_at', 'sent_by'],
    placement_profile: ['enrolment_id', 'skills', 'resume_name', 'project_url', 'project_status', 'assessment_score', 'assessment_result', 'training_notes', 'training_confirmed_by', 'training_confirmed_at', 'readiness', 'mock_result', 'mock_link', 'review_notes', 'reviewed_by', 'ready_at', 'revision'],
    course_transfer: ['source_enrolment_id', 'target_enrolment_id', 'credit', 'reason'],
    attendance: ['batch_id', 'enrolment_id', 'class_date', 'status'],
    batch: ['name', 'course_id', 'trainer_id', 'start_date', 'class_days', 'start_time', 'end_time', 'capacity', 'status'],
    lead: ['name', 'course_id', 'counsellor_id', 'source', 'mode', 'status', 'follow_up', 'company', 'designation', 'industry', 'rating', 'employee_count', 'annual_revenue'],
    enrolment: ['student_id', 'lead_id', 'course_id', 'counsellor_id', 'trainer_id', 'batch', 'batch_id', 'batch_timing', 'start_date', 'total_fee', 'progress', 'placement', 'enrolment_status'],
    payment: ['enrolment_id', 'amount', 'method', 'reference'],
    course: ['name', 'category', 'duration', 'fee'],
    user: ['name', 'role', 'active'],
    contact: ['name', 'designation', 'account_id', 'owner_id'],
    account: ['name', 'industry', 'owner_id'],
    deal: ['name', 'contact_id', 'account_id', 'owner_id', 'amount', 'stage', 'closing_date'],
    activity: ['type', 'subject', 'entity', 'entity_id', 'owner_id', 'due_at', 'status', 'priority'],
    learning_task: ['title', 'student_id', 'trainer_id', 'enrolment_id', 'assigned_on', 'due_date', 'priority', 'status', 'revision'],
};
export async function recordAudit(user, action, entity, id, options = {}) {
    const tables = { batch: 'batches', lead: 'leads', enrolment: 'enrolments', payment: 'payments', course: 'courses', user: 'users', contact: 'crm_contacts', account: 'crm_accounts', deal: 'crm_deals', activity: 'crm_activities', learning_task: 'learning_tasks' };
    const after = options.after ?? (tables[entity] ? (await repository.findAuditRecord(tables, entity, id)) : {}) ?? {};
    const changes = (fields[entity] ?? []).filter(field => (field in after || field in (options.before ?? {})) && options.before?.[field] !== after[field]).map(field => ({ field, before: options.before?.[field] ?? null, after: after[field] ?? null }));
    // Only allowlisted business fields enter the log; request bodies and credentials never do.
    const details = options.before || /created|recorded|enrolled/.test(action.toLowerCase()) ? { changes } : {};
    let recordLabel = after.name ?? after.reference;
    if (entity === 'enrolment')
        recordLabel = (await repository.findEnrolmentLabel(id))?.label;
    const label = options.label ?? String(recordLabel ?? `${entity} #${id}`);
    await repository.insertEvent(user?.id ?? null, action, entity, id, user?.name ?? options.system ?? 'Unauthenticated visitor', user?.access_profile || user?.role || (options.system ? 'integration' : 'unauthenticated'), label, options.outcome ?? 'success', JSON.stringify(details));
}
export async function listEvents(input) {
    const clauses = [repository.businessEventCondition], values = [];
    const bad = (message) => { throw new HttpError(400, message); };
    const q = input.query;
    const allowed = ['q', 'entity', 'actor', 'outcome', 'from', 'to', 'page', 'export'];
    if (Object.keys(q).some(key => !allowed.includes(key))) {
        bad('Unknown audit filter.');
        return;
    }
    for (const key of allowed) {
        if (q[key] !== undefined && typeof q[key] !== 'string') {
            bad('Invalid audit filter.');
            return;
        }
    }
    if (q.export !== undefined && q.export !== '1') {
        bad('Invalid export option.');
        return;
    }
    if (q.q) {
        if (String(q.q).length > 200) {
            bad('Search must be at most 200 characters.');
            return;
        }
        const search = `%${String(q.q).replace(/[\\%_]/g, '\\$&')}%`;
        clauses.push("(a.action LIKE ? ESCAPE '\\' OR a.actor_name LIKE ? ESCAPE '\\' OR a.record_label LIKE ? ESCAPE '\\' OR (a.entity || ' #' || a.entity_id) LIKE ? ESCAPE '\\')");
        values.push(search, search, search, search);
    }
    if (q.entity) {
        if (![...Object.keys(fields), 'session', 'audit'].includes(String(q.entity))) {
            bad('Invalid record type.');
            return;
        }
        clauses.push('a.entity=?');
        values.push(String(q.entity));
    }
    if (q.actor) {
        const actor = Number(q.actor);
        if (!Number.isSafeInteger(actor) || actor < 0) {
            bad('Invalid actor.');
            return;
        }
        clauses.push('COALESCE(a.actor_id,0)=?');
        values.push(actor);
    }
    if (q.outcome) {
        if (!['success', 'failure'].includes(String(q.outcome))) {
            bad('Invalid outcome.');
            return;
        }
        clauses.push('a.outcome=?');
        values.push(String(q.outcome));
    }
    for (const key of ['from', 'to'])
        if (q[key]) {
            const value = String(q[key]);
            if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) {
                bad('Enter valid dates.');
                return;
            }
            // IST calendar boundaries, including the entire end date.
            clauses.push(`a.created_at ${key === 'from' ? '>=' : '<'} ?`);
            const instant = Date.parse(`${value}T00:00:00+05:30`) + (key === 'to' ? 86400000 : 0);
            values.push(new Date(instant).toISOString().slice(0, 19).replace('T', ' '));
        }
    if (q.from && q.to && String(q.from) > String(q.to)) {
        bad('Start date must be on or before end date.');
        return;
    }
    const page = Number(q.page ?? 1), pageSize = 25;
    if (!Number.isSafeInteger(page) || page < 1 || page > 1000000) {
        bad('Invalid page.');
        return;
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const total = Number((await repository.countEvents(where, ...values))?.total);
    const exporting = q.export === '1';
    if (exporting && total > 5000) {
        bad('Narrow your filters to 5,000 events or fewer before exporting.');
        return;
    }
    const rows = (await repository.listEvents(where, ...values, exporting ? 5000 : pageSize, exporting ? 0 : (page - 1) * pageSize))
        .map(row => ({ ...row, details: JSON.parse(String(row.details)) }));
    const actors = (await repository.listActors());
    if (exporting)
        await recordAudit(input.user, 'Activity log exported', 'audit', 0, { label: `${total} events exported` });
    return { rows, total, page, pageSize, actors };
}
