// @ts-nocheck
import { requireCompletionPayment } from '../placements/fee-clearance.js';
import * as repository from './enrolments.repository.js';
import { initialPayment, saveInitialPayment } from '../payments/initial-payment.js';

import { hashPassword, transaction } from '../../database/db.js';

import { CLOSED_LEAD_STATUSES } from '../leads/lead-statuses.js';

import { fail, str, integer, date } from '../../shared/validation.js';
import { course, ownedLead } from '../../shared/records.service.js';

import { recordAudit as audit } from '../audit/audit.service.js';
import { admissionBatch, batchTiming } from '../batches/batches.service.js';
import { attachEnrolment } from '../batches/batches.repository.js';

export async function enrolLead(input) {
    const lead = await ownedLead(input);
    const b = input.body;
    if (CLOSED_LEAD_STATUSES.includes(lead.status) || lead.converted_at)
        fail(409, 'Only active, unconverted leads can be enrolled.');
    const courseId = await course(b.course_id === undefined ? lead.course_id : b.course_id);
    const shared = b.batch_id !== undefined && b.batch_id !== null && b.batch_id !== '';
    const batch = shared ? '' : str(b.batch, 'Batch', 100), start = shared ? '' : date(b.start_date, 'Start date'), fee = integer(b.total_fee, 'Total fee');
    const payment = initialPayment(b, fee, input.user);
    const password = str(b.password, 'Student temporary password');
    if (password.length < 12)
        fail(400, 'Student password must contain at least 12 characters.');
    const id = await transaction(async () => {
        const selectedBatch = await admissionBatch(b, courseId);
        let student = (await repository.findExistingUser(lead.email));
        if (student)
            fail(409, 'An account with this email already exists. Contact the administrator.');
        const result = (await repository.insertStudent(lead.name, lead.email, hashPassword(password)));
        const enrolment = (await repository.insertEnrolment(Number(result.id), lead.id, courseId, lead.counsellor_id, selectedBatch?.name ?? batch, selectedBatch?.start_date ?? start, fee));
        if (selectedBatch) await attachEnrolment(Number(enrolment.id), selectedBatch, batchTiming(selectedBatch));
        await saveInitialPayment(Number(enrolment.id), payment, input.user);
        (await repository.markLeadConverted(lead.id));
        await audit(input.user, 'Student enrolled', 'enrolment', Number(enrolment.id));
        await audit(input.user, 'Lead updated to Enrolled', 'lead', lead.id, { before: lead });
        return Number(enrolment.id);
    });
    return { id };
}
export async function updateEnrolment(input) {
    if (input.user.access_profile !== 'trainer')
        fail(403, 'Only the assigned trainer can update course progress.');
    const id = integer(input.params.id, 'Enrolment');
    if (!input.body || Array.isArray(input.body) || Object.keys(input.body).some(key => key !== 'progress') ||
        !['number', 'string'].includes(typeof input.body.progress) || String(input.body.progress).trim() === '')
        fail(400, 'Provide only course completion progress.');
    const progress = integer(input.body.progress, 'Progress', 0, 100);
    await transaction(async () => {
        const before = await repository.lockAssignedEnrolment(id, input.user.id);
        if (!before) fail(404, 'Assigned enrolment not found.');
        if (progress === 100) await requireCompletionPayment(id);
        const result = await repository.updateCourseProgress(progress, id, input.user.id);
        if (!result.changes) fail(409, 'Trainer assignment changed. Refresh and try again.');
        await audit(input.user, 'Course progress updated', 'enrolment', id, { before });
    });
    return { ok: true };
}
