// @ts-nocheck
import * as repository from './leads.repository.js';

import { transaction } from '../../database/db.js';
import { LEAD_SOURCES } from '../leads/lead-sources.js';
import { EDITABLE_LEAD_STATUSES } from '../leads/lead-statuses.js';

import { LEAD_METADATA_COLUMNS } from '../leads/leads.validation.js';
import { fail, str, choice, email, date } from '../../shared/validation.js';
import { counsellor, course, ownedLead } from '../../shared/records.service.js';
import { leadMetadata } from '../leads/lead-metadata.validation.js';
import { recordAudit as audit } from '../audit/audit.service.js';

export async function createLead(input) {
    const b = input.body;
    const phone = str(b.phone, 'Phone', 20);
    if (!/^\+?[\d\s()-]{10,20}$/.test(phone))
        fail(400, 'Enter a valid phone number.');
    const values = [str(b.name, 'Name', 100), email(b.email), phone, await course(b.course_id), input.user.role === 'admin' ? await counsellor(b.counsellor_id) : input.user.id,
        choice(b.source, LEAD_SOURCES, 'source'), choice(b.mode, ['Online', 'Classroom'], 'mode'), b.follow_up ? date(b.follow_up, 'Follow-up') : null];
    const extras = leadMetadata(b);
    const status = choice(b.status ?? 'Not contacted', EDITABLE_LEAD_STATUSES, 'status');
    const id = await transaction(async () => {
        const columns = ['name', 'email', 'phone', 'course_id', 'counsellor_id', 'source', 'mode', 'follow_up', ...LEAD_METADATA_COLUMNS, 'status'];
        const result = (await repository.insertLead(columns, ...values, ...extras, status));
        await audit(input.user, 'Lead created', 'lead', Number(result.id));
        return Number(result.id);
    });
    return { id };
}
export async function updateLead(input) {
    const lead = await ownedLead(input);
    const b = input.body;
    if (['Enrolled', 'Converted'].includes(lead.status) || lead.converted_at)
        fail(409, 'Converted leads cannot be changed.');
    const status = choice(b.status ?? lead.status, EDITABLE_LEAD_STATUSES, 'status');
    const follow = b.follow_up === undefined ? lead.follow_up : b.follow_up ? date(b.follow_up, 'Follow-up') : null;
    const assigned = input.user.role === 'admin' ? await counsellor(b.counsellor_id ?? lead.counsellor_id) : input.user.id;
    const name = b.name === undefined ? lead.name : str(b.name, 'Name', 100), address = b.email === undefined ? lead.email : email(b.email), phone = b.phone === undefined ? lead.phone : str(b.phone, 'Phone', 20);
    if (!/^\+?[\d\s()-]{10,20}$/.test(phone))
        fail(400, 'Enter a valid phone number.');
    const extras = leadMetadata(b, lead);
    const courseId = b.course_id === undefined ? lead.course_id : await course(b.course_id), source = b.source === undefined || b.source === lead.source ? lead.source : choice(b.source, LEAD_SOURCES, 'source'), mode = b.mode === undefined ? lead.mode : choice(b.mode, ['Online', 'Classroom'], 'mode');
    await transaction(async () => {
        (await repository.updateLead(LEAD_METADATA_COLUMNS, status, follow, assigned, name, address, phone, ...extras, courseId, source, mode, lead.id));
        if (assigned !== lead.counsellor_id)
            (await repository.reassignOpenActivities(assigned, lead.id, lead.counsellor_id));
        await audit(input.user, `Lead updated to ${status}`, 'lead', lead.id, { before: lead });
    });
    return { ok: true };
}
export async function listNotes(input) {
    const lead = await ownedLead(input);
    return (await repository.listNotes(lead.id));
}
export async function addNote(input) {
    const lead = await ownedLead(input);
    const body = str(input.body.body, 'Note', 2000);
    await transaction(async () => { (await repository.insertNote(lead.id, input.user.id, body)); await audit(input.user, 'Counselling note added', 'lead', lead.id); });
    return { ok: true };
}
