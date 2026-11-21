// @ts-nocheck
import * as repository from './crm.repository.js';
import { allowed, filterCrmWorkspace } from '../../middleware/access.js';
import { transaction, hashPassword } from '../../database/db.js';
import { initialPayment, saveInitialPayment } from '../payments/initial-payment.js';
import { admissionBatch, batchTiming } from '../batches/batches.service.js';
import { attachEnrolment } from '../batches/batches.repository.js';
import { recordAudit } from '../audit/audit.service.js';
import { EDITABLE_LEAD_STATUSES, CLOSED_LEAD_STATUSES } from '../leads/lead-statuses.js';
import { fail, text, id, amount, day, choice, activityTime, email, phone, website } from './crm.validation.js';

export const dealStages = ['Qualification', 'Needs analysis', 'Proposal', 'Negotiation', 'Closed won', 'Closed lost'];
const leadStages = EDITABLE_LEAD_STATUSES;
const tables = { lead: 'leads', contact: 'crm_contacts', account: 'crm_accounts', deal: 'crm_deals' };
async function owner(value) { const n = id(value, 'owner'); if (!(await repository.findActiveOwner(n)))
    fail(400, 'Choose an active staff owner.'); return n; }
async function canRead(entity, row, user) {
    if (user.role === 'admin' || Number(entity === 'lead' ? row.counsellor_id : row.owner_id) === user.id)
        return true;
    return entity === 'account' && Boolean((await repository.findOwnedAccountRelation(row.id, user.id, row.id, user.id)));
}
async function record(entity, value, user, edit = false) {
    const table = tables[entity];
    if (!table)
        fail(400, 'Invalid record type.');
    const row = (await repository.findRecord(table, id(value)));
    if (!row || !await canRead(entity, row, user) || (edit && user.role !== 'admin' && Number(entity === 'lead' ? row.counsellor_id : row.owner_id) !== user.id))
        fail(404, 'Record not found.');
    return row;
}
async function audit(user, action, entity, recordId, before) { await recordAudit(user, action, entity, recordId, before ? { before } : {}); }
async function editableDeal(value, user) {
    const deal = await repository.lockDeal(id(value));
    if (!deal || !await canRead('deal', deal, user)) fail(404, 'Record not found.');
    if (await repository.findDealEnrolmentLink(deal.id)) fail(409, 'This deal already has a student enrolment and cannot be edited. Record payments separately in Fees & payments.');
    return deal;
}
export async function getCrmWorkspace(user) {
    if (user.role === 'student')
        return {};
    const all = user.role === 'admin', args = all ? [] : [user.id];
    return filterCrmWorkspace(user, {
        owners: (await repository.listOwners()),
        accounts: (await repository.listAccounts(all, ...(all ? [] : [user.id, user.id, user.id]))),
        contacts: (await repository.listContacts(all, ...args)),
        deals: (await repository.listDeals(all, ...args)),
        activities: (await repository.listActivities(all, ...args)),
    });
}
async function saveRecord(entity, input, existing) {
    const b = input.body, ownerId = input.user.role === 'admin' ? await owner(b.owner_id ?? existing?.owner_id ?? input.user.id) : input.user.id;
    const name = text(b.name, 'name', 150);
    let values, columns;
    if (entity === 'account') {
        columns = ['name', 'website', 'phone', 'industry', 'owner_id'];
        values = [name, website(b.website), phone(b.phone), text(b.industry, 'industry', 100, true), ownerId];
    }
    else if (entity === 'contact') {
        const accountId = b.account_id ? Number((await record('account', b.account_id, input.user)).id) : null;
        columns = ['name', 'email', 'phone', 'designation', 'account_id', 'owner_id', 'current_address', 'permanent_address'];
        values = [name, email(b.email), phone(b.phone), text(b.designation, 'designation', 100, true), accountId, ownerId, text(b.current_address ?? existing?.current_address, 'current address', 500, true), text(b.permanent_address ?? existing?.permanent_address, 'permanent address', 500, true)];
    }
    else {
        const contact = await record('contact', b.contact_id, input.user), accountId = b.account_id ? Number((await record('account', b.account_id, input.user)).id) : contact.account_id ?? null;
        if (contact.owner_id !== ownerId)
            fail(400, 'Deal owner must match the contact owner.');
        if (contact.account_id && accountId !== contact.account_id)
            fail(400, 'Use the contact’s company account.');
        columns = ['name', 'contact_id', 'account_id', 'owner_id', 'amount', 'closing_date', 'stage'];
        values = [name, contact.id, accountId, ownerId, amount(b.amount), day(b.closing_date), choice(b.stage, dealStages)];
    }
    return await transaction(async () => {
        let recordId;
        if (existing) {
            recordId = Number(existing.id);
            if (entity === 'deal') await editableDeal(recordId, input.user);
            (await repository.updateRecord(tables, entity, columns, ...values, recordId));
        }
        else
            recordId = Number((await repository.insertRecord(tables, entity, columns, ...values)).id);
        if (entity === 'contact' && existing && existing.owner_id !== ownerId) {
            for (const child of (await repository.listContactDeals(recordId))) {
                (await repository.updateDealOwner(ownerId, Number(child.id)));
                await audit(input.user, 'Deal reassigned with contact', 'deal', Number(child.id), child);
            }
            for (const child of (await repository.listConvertedContactLeads(recordId))) {
                (await repository.updateLeadOwner(ownerId, Number(child.id)));
                await audit(input.user, 'Converted lead reassigned with contact', 'lead', Number(child.id), child);
            }
            (await repository.reassignContactActivities(ownerId, existing.owner_id, recordId, recordId));
        }
        await audit(input.user, `${entity[0].toUpperCase() + entity.slice(1)} ${existing ? 'updated' : 'created'}`, entity, recordId, existing);
        return { id: recordId };
    });
}
export async function getWorkspace(input) { return await getCrmWorkspace(input.user); }
export async function getRecord(input) {
    const entity = String(input.params.entity), row = await record(entity, input.params.id, input.user), recordId = Number(row.id);
    const sourceLeads = entity === 'contact' ? (await repository.listSourceLeads(recordId)).map(r => Number(r.lead_id)) : [];
    const legacyNotes = entity === 'lead' ? [recordId] : sourceLeads;
    const relatedNotes = await Promise.all(legacyNotes.map(leadId => repository.listLegacyNotes(leadId)));
    const notes = [...(await repository.listRecordNotes(entity, recordId)), ...relatedNotes.flat()].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    const activities = (await repository.listRecordActivities(entity, recordId));
    const relatedTimeline = await Promise.all(sourceLeads.map(leadId => repository.listLeadTimeline(leadId)));
    const timeline = [...(await repository.listRecordTimeline(entity, recordId)), ...relatedTimeline.flat()].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || Number(b.id) - Number(a.id)).map(r => ({ ...r, details: JSON.parse(String(r.details)) }));
    const conversion = entity === 'lead' ? ((await repository.findLeadConversion(recordId)) ?? null) : null;
    const workspace = await getCrmWorkspace(input.user);
    const related = { contacts: (workspace.contacts ?? []).filter((r) => entity === 'account' && r.account_id === recordId || entity === 'lead' && conversion?.contact_id === r.id || entity === 'deal' && r.id === row.contact_id), deals: (workspace.deals ?? []).filter((r) => entity === 'account' && r.account_id === recordId || entity === 'contact' && r.contact_id === recordId || entity === 'lead' && conversion?.deal_id === r.id), accounts: (workspace.accounts ?? []).filter((r) => r.id === row.account_id || entity === 'lead' && r.id === conversion?.account_id) };
    const actor = (await repository.findOwnerName(entity === 'lead' ? row.counsellor_id : row.owner_id));
    const enrolment = entity === 'deal' ? (await repository.findDealEnrolment(recordId)) : null;
    return { entity, record: { ...row, owner: actor?.name }, notes, activities, timeline, related, conversion, enrolment };
}
export async function addNote(input) {
    const entity = String(input.params.entity), row = await record(entity, input.params.id, input.user), body = text(input.body.body, 'note', 2000);
    await transaction(async () => { (await repository.insertNote(entity, row.id, input.user.id, body)); await audit(input.user, 'Note added', entity, row.id); });
    return { ok: true };
}
export async function getConversion(input) {
    const lead = await record('lead', input.params.id, input.user);
    if (['Enrolled', 'Converted'].includes(lead.status) || (await repository.findConversionForPreview(lead.id)))
        fail(409, 'This lead is already converted.');
    const contact = (await repository.findMatchingContact(lead.email));
    const account = lead.company ? (await repository.findMatchingAccount(lead.company)) : undefined;
    if (contact && !await canRead('contact', contact, input.user) || account && !await canRead('account', account, input.user))
        fail(409, 'A matching record exists outside your access. Ask an administrator to convert this lead.');
    return { lead, contact: contact ?? null, account: account ?? null };
}
export async function convertLead(input) {
    const lead = await record('lead', input.params.id, input.user), b = input.body;
    if (CLOSED_LEAD_STATUSES.includes(lead.status) || (await repository.findExistingConversion(lead.id)))
        fail(409, 'Only open, unconverted leads can be converted.');
    const ownerId = input.user.role === 'admin' ? await owner(b.owner_id ?? lead.counsellor_id) : lead.counsellor_id;
    if (typeof b.create_deal !== 'boolean')
        fail(400, 'Choose whether to create a deal.');
    const deal = b.create_deal ? { name: text(b.deal?.name, 'deal name', 150), amount: amount(b.deal?.amount), closing_date: day(b.deal?.closing_date), stage: choice(b.deal?.stage, dealStages) } : null;
    const result = await transaction(async () => {
        let accountId = null, reusedAccount = false;
        if (b.account_id) {
            const existing = await record('account', b.account_id, input.user);
            accountId = Number(existing.id);
            reusedAccount = true;
        }
        else if (lead.company) {
            const existing = (await repository.findConversionAccount(lead.company));
            if (existing) {
                if (!await canRead('account', existing, input.user))
                    fail(409, 'Matching company account requires administrator access.');
                accountId = Number(existing.id);
                reusedAccount = true;
            }
            else {
                accountId = Number((await repository.insertConvertedAccount(lead.company, lead.website, lead.phone, lead.industry, ownerId)).id);
                await audit(input.user, 'Account created from lead', 'account', accountId);
            }
        }
        let contact = b.contact_id ? await record('contact', b.contact_id, input.user) : (await repository.findConversionContact(lead.email));
        const reusedContact = Boolean(contact);
        if (contact) {
            if (!await canRead('contact', contact, input.user) || String(contact.email).toLowerCase() !== String(lead.email).toLowerCase())
                fail(409, 'Select the matching contact for this lead email.');
            if (contact.owner_id !== ownerId)
                fail(409, 'Use the existing contact owner when converting this lead.');
            if (accountId && contact.account_id && contact.account_id !== accountId)
                fail(409, 'The existing contact belongs to a different account.');
            if (!accountId)
                accountId = contact.account_id;
            else if (!contact.account_id) {
                (await repository.linkContactAccount(accountId, contact.id));
                await audit(input.user, 'Contact linked to account', 'contact', contact.id, contact);
            }
        }
        else {
            const contactId = Number((await repository.insertConvertedContact(lead.name, lead.email, lead.phone, lead.designation, accountId, ownerId, lead.current_address, lead.permanent_address)).id);
            contact = { id: contactId };
            await audit(input.user, 'Contact created from lead', 'contact', contactId);
        }
        const contactId = Number(contact.id);
        let dealId = null;
        if (reusedContact) {
            (await repository.fillContactAddresses(lead.current_address, lead.permanent_address, contactId));
        }
        if (deal) {
            dealId = Number((await repository.insertConvertedDeal(deal.name, contactId, accountId, ownerId, deal.amount, deal.closing_date, deal.stage)).id);
            await audit(input.user, 'Deal created from lead', 'deal', dealId);
        }
        (await repository.insertConversion(lead.id, contactId, accountId, dealId, input.user.id));
        (await repository.markLeadConverted(ownerId, lead.id));
        (await repository.moveLeadActivities(contactId, lead.id));
        (await repository.moveLeadNotes(contactId, lead.id));
        await audit(input.user, 'Lead converted', 'lead', lead.id, lead);
        return { lead_id: lead.id, contact_id: contactId, account_id: accountId, deal_id: dealId, reused_contact: reusedContact, reused_account: reusedAccount };
    });
    return result;
}
export async function bulkUpdateLeads(input) {
    const b = input.body;
    if (!Array.isArray(b.ids) || !b.ids.length || b.ids.length > 100)
        fail(400, 'Choose between 1 and 100 leads.');
    const rows = await Promise.all([...new Set(b.ids)].map(value => record('lead', value, input.user)));
    for (const row of rows) {
        if (['Enrolled', 'Converted'].includes(row.status) || await repository.findBulkLeadConversion(row.id)) {
            fail(409, 'Converted leads cannot be changed.');
        }
    }
    if (!['stage', 'owner'].includes(b.action))
        fail(400, 'Invalid bulk action.');
    if (b.action === 'owner' && input.user.role !== 'admin')
        fail(403, 'Only administrators can reassign leads.');
    const value = b.action === 'stage' ? choice(b.status, leadStages) : await owner(b.owner_id);
    await transaction(async () => { for (const row of rows) {
        (await repository.updateBulkLead(b, value, row.id));
        if (b.action === 'owner')
            (await repository.reassignOpenLeadActivities(value, row.id, row.counsellor_id));
        await audit(input.user, b.action === 'stage' ? `Lead updated to ${value}` : 'Lead reassigned', 'lead', row.id, row);
    } });
    return { updated: rows.length };
}
export async function createRecord(input, entity) { return await saveRecord(entity, input); }
export async function updateRecord(input, entity) { return await saveRecord(entity, input, await record(entity, input.params.id, input.user, true)); }
export async function updateDealStage(input) {
    const stage = choice(input.body.stage, dealStages);
    await transaction(async () => {
        const row = await editableDeal(input.params.id, input.user);
        await repository.updateDealStage(stage, row.id);
        await audit(input.user, `Deal moved to ${stage}`, 'deal', row.id, row);
    });
    return { ok: true };
}
export async function getDealEnrolment(input) {
    const deal = await record('deal', input.params.id, input.user), contact = await record('contact', deal.contact_id, input.user);
    const user = (await repository.findContactAccountStatus(contact.email));
    if (user && (user.role !== 'student' || !user.active))
        fail(409, 'The contact email belongs to an inactive or staff account. Ask an administrator.');
    return { existing_student: Boolean(user), contact, deal };
}
export async function enrolDeal(input) {
    const deal = await record('deal', input.params.id, input.user), contact = await record('contact', deal.contact_id, input.user), b = input.body;
    if (deal.stage !== 'Closed won')
        fail(409, 'Only closed-won deals can create a course enrolment.');
    if ((await repository.findDealEnrolmentLink(deal.id)))
        fail(409, 'This deal already has an enrolment.');
    const courseId = id(b.course_id, 'course');
    if (!(await repository.findEnrolmentCourse(courseId)))
        fail(400, 'Select a valid course.');
    const shared = b.batch_id !== undefined && b.batch_id !== null && b.batch_id !== '';
    const batch = shared ? '' : text(b.batch, 'batch', 100), start = shared ? '' : day(b.start_date), fee = amount(b.total_fee);
    if (fee < 1)
        fail(400, 'Course fee must be at least one rupee.');
    const payment = initialPayment(b, fee, input.user);
    const result = await transaction(async () => {
        // Share the deal lock with edits so enrolment cannot race a stage change.
        const current = await editableDeal(deal.id, input.user);
        if (current.stage !== 'Closed won') fail(409, 'Only closed-won deals can create a course enrolment.');
        if (current.contact_id !== deal.contact_id || current.owner_id !== deal.owner_id) fail(409, 'This deal changed. Refresh it before enrolling the student.');
        const selectedBatch = await admissionBatch(b, courseId);
        let student = (await repository.findEnrolmentUser(contact.email));
        if (student && (student.role !== 'student' || !student.active))
            fail(409, 'Contact email belongs to an inactive or staff account.');
        if (!student) {
            const password = text(b.password, 'initial student password');
            if (password.length < 12)
                fail(400, 'Use an initial password of at least 12 characters.');
            const studentId = Number((await repository.insertStudent(contact.name, contact.email, hashPassword(password))).id);
            (await repository.insertStudentProfile(studentId, contact.phone));
            student = { id: studentId };
        }
        const source = (await repository.findDealSourceLead(deal.id));
        const leadId = source && !(await repository.findExistingLeadEnrolment(Number(source.lead_id))) ? Number(source.lead_id) : null;
        const enrolmentId = Number((await repository.insertEnrolment(Number(student.id), leadId, courseId, deal.owner_id, selectedBatch?.name ?? batch, selectedBatch?.start_date ?? start, fee)).id);
        if (selectedBatch) await attachEnrolment(enrolmentId, selectedBatch, batchTiming(selectedBatch));
        await saveInitialPayment(enrolmentId, payment, input.user);
        (await repository.insertDealEnrolmentLink(deal.id, enrolmentId));
        await audit(input.user, 'Student enrolled from deal', 'enrolment', enrolmentId);
        await audit(input.user, 'Course enrolment linked', 'deal', deal.id);
        return { id: enrolmentId };
    });
    return result;
}
export async function exportRecords(input) {
    const module = choice(input.body.module, ['leads', 'contacts', 'accounts', 'deals', 'tasks', 'meetings', 'calls', 'reports', 'forecasts']);
    await recordAudit(input.user, `${module[0].toUpperCase() + module.slice(1)} exported`, 'audit', 0, { label: module + ' CSV export' });
    return { ok: true };
}
export async function createActivity(input) {
    if (!allowed(input.user, `${input.body.entity}s`))
        fail(403, 'Related module access is required.');
    const b = input.body, entity = choice(b.entity, Object.keys(tables)), target = await record(entity, b.entity_id, input.user), ownerId = input.user.role === 'admin' ? await owner(b.owner_id ?? input.user.id) : input.user.id;
    const assignee = (await repository.findActivityOwner(ownerId));
    if (!await canRead(entity, target, assignee))
        fail(400, 'Activity owner needs access to the related record.');
    const type = choice(b.type, ['task', 'meeting', 'call']), subject = text(b.subject, 'subject', 150), priority = choice(b.priority ?? 'Normal', ['Low', 'Normal', 'High']), description = text(b.description, 'description', 2000, true);
    const due = activityTime(b.due_at);
    const activityId = await transaction(async () => { const value = Number((await repository.insertActivity(type, subject, entity, target.id, ownerId, due, priority, description)).id); await audit(input.user, `${type[0].toUpperCase() + type.slice(1)} scheduled`, entity, target.id); await recordAudit(input.user, 'Activity created', 'activity', value, { label: subject }); return value; });
    return { id: activityId };
}
export async function updateActivity(input) {
    const activityId = id(input.params.id), row = (await repository.findActivity(activityId));
    if (!row || input.user.role !== 'admin' && row.owner_id !== input.user.id)
        fail(404, 'Activity not found.');
    if (!allowed(input.user, `${row.entity}s`) || (input.body.entity && !allowed(input.user, `${input.body.entity}s`)))
        fail(403, 'Related module access is required.');
    await record(row.entity, row.entity_id, input.user);
    const b = input.body, status = choice(b.status ?? row.status, ['Open', 'Completed', 'Cancelled']), entity = choice(b.entity ?? row.entity, Object.keys(tables)), target = await record(entity, b.entity_id ?? row.entity_id, input.user);
    const ownerId = input.user.role === 'admin' ? await owner(b.owner_id ?? row.owner_id) : input.user.id;
    const assignee = (await repository.findUpdatedActivityOwner(ownerId));
    if (!await canRead(entity, target, assignee))
        fail(400, 'Activity owner needs access to the related record.');
    const type = choice(b.type ?? row.type, ['task', 'meeting', 'call']), subject = b.subject === undefined ? row.subject : text(b.subject, 'subject', 150), due = b.due_at === undefined ? row.due_at : activityTime(b.due_at), priority = choice(b.priority ?? row.priority, ['Low', 'Normal', 'High']), description = b.description === undefined ? row.description : text(b.description, 'description', 2000, true);
    await transaction(async () => {
        (await repository.updateActivity(type, subject, entity, target.id, ownerId, due, priority, description, status, status === 'Completed' ? (row.completed_at || new Date().toISOString()) : null, activityId));
        if (entity !== row.entity || target.id !== row.entity_id)
            await audit(input.user, 'Activity moved to another record', row.entity, row.entity_id);
        const action = status !== row.status ? `${type} ${status.toLowerCase()}` : 'Activity updated';
        await audit(input.user, action, entity, target.id);
        await recordAudit(input.user, action, 'activity', activityId, { before: row, label: subject });
    });
    return { ok: true };
}
