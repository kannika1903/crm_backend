// @ts-nocheck
import { transaction } from '../../database/db.js';
import { allowed } from '../../middleware/access.js';
import { integer, str, fail } from '../../shared/validation.js';
import { course } from '../../shared/records.service.js';
import { admissionBatch, batchTiming } from '../batches/batches.service.js';
import { attachEnrolment } from '../batches/batches.repository.js';
import { insertEnrolment } from './enrolments.repository.js';
import * as repository from './transfers.repository.js';
import { recordAudit } from '../audit/audit.service.js';

export async function transferCourse(input) {
    if (!allowed(input.user, 'transfers', true)) fail(403, 'Only an administrator can approve a course transfer.');
    const sourceId = integer(input.params.id, 'Enrolment');
    const courseId = await course(input.body.course_id);
    const batchId = integer(input.body.batch_id, 'New batch');
    const fee = integer(input.body.total_fee, 'Agreed course fee');
    const credit = integer(input.body.credit, 'Transfer credit', 0);
    const reason = str(input.body.reason, 'Transfer reason', 1000);
    return transaction(async () => {
        const preview = await repository.sourceEnrolment(sourceId);
        if (!preview) fail(404, 'Enrolment not found.');
        // Batch before enrolment matches admission/attendance lock order.
        const batch = await admissionBatch({ batch_id: batchId }, courseId);
        // Serialize transfers for one student, including transfers from different courses.
        if (!await repository.lockStudent(preview.student_id)) fail(409, 'Choose an active student account.');
        const source = await repository.sourceEnrolment(sourceId, true);
        if (!source || source.enrolment_status !== 'Active') fail(409, 'Only active enrolments can be transferred. Refresh the page.');
        if (source.course_id === courseId) fail(400, 'Choose a different course. Use batch assignment to change batches within a course.');
        if (await repository.conflictingEnrolment(source.student_id, courseId, batchId)) fail(409, 'This student already has an active enrolment for that course or a record in that batch. Choose another eligible batch.');
        const available = Number((await repository.creditAvailable(sourceId)).available);
        if (credit > available) fail(400, 'Transfer credit exceeds the funds available on the old enrolment.');
        if (credit > fee) fail(400, 'Transfer credit cannot exceed the new course fee.');
        const targetId = Number((await insertEnrolment(source.student_id, null, courseId, source.counsellor_id, batch.name, batch.start_date, fee)).id);
        await attachEnrolment(targetId, batch, batchTiming(batch));
        const transfer = await repository.insertTransfer(sourceId, targetId, credit, reason, input.user.id);
        await repository.retireEnrolment(sourceId);
        await recordAudit(input.user, 'Course transfer approved', 'course_transfer', transfer.id, {
            after: { source_enrolment_id: sourceId, target_enrolment_id: targetId, credit, reason }, label: `Enrolment #${sourceId} → #${targetId}`,
        });
        await recordAudit(input.user, 'Enrolment transferred', 'enrolment', sourceId, { before: source });
        await recordAudit(input.user, 'Student enrolled by course transfer', 'enrolment', targetId);
        return { id: targetId, transfer_id: transfer.id };
    });
}
