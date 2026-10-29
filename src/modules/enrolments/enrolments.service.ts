// @ts-nocheck
import * as repository from './enrolments.repository.js';

import { hashPassword, transaction } from '../../database/db.js';

import { CLOSED_LEAD_STATUSES } from '../leads/lead-statuses.js';

import { fail, str, integer, choice, date } from '../../shared/validation.js';
import { ownedLead } from '../../shared/records.service.js';

import { recordAudit as audit } from '../audit/audit.service.js';

export async function enrolLead(input) {
    const lead = await ownedLead(input);
    const b = input.body;
    if (CLOSED_LEAD_STATUSES.includes(lead.status) || lead.converted_at)
        fail(409, 'Only active, unconverted leads can be enrolled.');
    const batch = str(b.batch, 'Batch', 100), start = date(b.start_date, 'Start date'), fee = integer(b.total_fee, 'Total fee');
    const password = str(b.password, 'Student temporary password');
    if (password.length < 12)
        fail(400, 'Student password must contain at least 12 characters.');
    const id = await transaction(async () => {
        let student = (await repository.findExistingUser(lead.email));
        if (student)
            fail(409, 'An account with this email already exists. Contact the administrator.');
        const result = (await repository.insertStudent(lead.name, lead.email, hashPassword(password)));
        const enrolment = (await repository.insertEnrolment(Number(result.id), lead.id, lead.course_id, lead.counsellor_id, batch, start, fee));
        (await repository.markLeadConverted(lead.id));
        await audit(input.user, 'Student enrolled', 'enrolment', Number(enrolment.id));
        await audit(input.user, 'Lead updated to Enrolled', 'lead', lead.id, { before: lead });
        return Number(enrolment.id);
    });
    return { id };
}
export async function updateEnrolment(input) {
    const id = integer(input.params.id, 'Enrolment');
    const before = (await repository.findEnrolment(id));
    if (!before)
        fail(404, 'Enrolment not found.');
    const progress = integer(input.body.progress, 'Progress', 0, 100);
    const placement = choice(input.body.placement, ['Training', 'Interview ready', 'Interviewing', 'Placed'], 'placement');
    await transaction(async () => { (await repository.updateProgressAndPlacement(progress, placement, id)); await audit(input.user, 'Learning / placement updated', 'enrolment', id, { before }); });
    return { ok: true };
}
