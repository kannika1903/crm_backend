// @ts-nocheck
import * as repository from './batches.repository.js';
import { transaction } from '../../database/db.js';
import { allowed } from '../../middleware/access.js';
import { fail, str, integer, date, choice } from '../../shared/validation.js';
import { course } from '../../shared/records.service.js';
import { recordAudit } from '../audit/audit.service.js';
import { assertTrainerAvailable } from './trainer-schedule.js';
import { plan as deliveryPlan } from '../delivery/delivery.repository.js';

const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const batchTiming = (batch) => `${batch.class_days} · ${batch.start_time}–${batch.end_time} IST`;
export async function workspaceBatches(user) {
    if (!allowed(user, 'batches')) return [];
    return repository.listBatches(user.access_profile === 'trainer' ? user.id : undefined);
}
export async function getBatch(input) {
    const batch = await repository.findBatch(integer(input.params.id, 'Batch'));
    if (!batch || (input.user.access_profile === 'trainer' && batch.trainer_id !== input.user.id)) fail(404, 'Batch not found.');
    const students = await repository.listMembers(batch.id, input.user.role === 'counsellor' && input.user.access_profile !== 'trainer' ? input.user.id : undefined);
    return { batch, students };
}
async function validated(body) {
    const name = str(body.name, 'Batch name', 100);
    const courseId = await course(body.course_id);
    const trainerId = integer(body.trainer_id, 'Trainer');
    if (!await repository.findTrainer(trainerId)) fail(400, 'Choose an active trainer.');
    const start = date(body.start_date, 'Start date');
    const enteredDays = str(body.class_days, 'Class days', 100).split(',').map(value => value.trim());
    const selectedDays = enteredDays.map(value => days.find(day => day.toLowerCase() === value.toLowerCase()));
    if (selectedDays.some(value => !value) || new Set(selectedDays).size !== selectedDays.length) fail(400, 'Enter unique weekday names separated by commas, for example Saturday, Sunday.');
    const classDays = days.filter(day => selectedDays.includes(day)).join(', ');
    const startTime = str(body.start_time, 'Start time', 5), endTime = str(body.end_time, 'End time', 5);
    if (![startTime, endTime].every(value => /^([01]\d|2[0-3]):[0-5]\d$/.test(value)) || startTime >= endTime) fail(400, 'End time must be later than start time on the same day.');
    return [name, courseId, trainerId, start, classDays, startTime, endTime, integer(body.capacity, 'Maximum students', 1, 200), choice(body.status ?? 'Active', ['Active', 'Completed'], 'batch status')];
}
export async function saveBatch(input) {
    const values = await validated(input.body);
    return transaction(async () => {
        const id = input.params.id ? integer(input.params.id, 'Batch') : null;
        // Serialize scheduling for this trainer, including simultaneous batch creations.
        // NO KEY UPDATE still permits admission foreign-key checks to take KEY SHARE.
        if (!await repository.findTrainer(values[2], true)) fail(400, 'Choose an active trainer.');
        let before;
        if (id) {
            before = await repository.findBatch(id, true);
            if (!before) fail(404, 'Batch not found.');
            const delivery = await deliveryPlan(id);
            if (delivery && (before.course_id !== values[1] || before.start_date !== values[3])) fail(409, 'A teaching plan fixes the batch course and start date. Create a new batch for a different plan.');
            if (delivery && values[8] === 'Completed' && delivery.status !== 'Completed') fail(409, 'Approve the course delivery completion request before marking this batch completed.');
            if (delivery?.status === 'Completed' && values[8] !== 'Completed') fail(409, 'Approved course delivery cannot be reopened from batch settings.');
            const members = Number((await repository.countMembers(id)).count);
            if (members && before.course_id !== values[1]) fail(409, 'A batch with students cannot change its course.');
            if (values[7] < members) fail(409, 'Maximum students cannot be lower than the number already enrolled.');
        }
        if (values[8] === 'Active') {
            await assertTrainerAvailable(values[2], { class_days: values[4], start_time: values[5], end_time: values[6] }, id ?? 0);
        }
        if (id) {
            await repository.updateBatch(id, values);
            const batch = { class_days: values[4], start_time: values[5], end_time: values[6] };
            await repository.updateMembers(id, values[0], batchTiming(batch), values[2], values[3]);
        }
        const batchId = id ?? Number((await repository.insertBatch(values)).id);
        await recordAudit(input.user, id ? 'Batch updated' : 'Batch created', 'batch', batchId, { before, label: values[0], after: Object.fromEntries(['name', 'course_id', 'trainer_id', 'start_date', 'class_days', 'start_time', 'end_time', 'capacity', 'status'].map((key, index) => [key, values[index]])) });
        return { id: batchId };
    });
}
// Call inside the admission transaction: the row lock serializes capacity checks.
export async function admissionBatch(body, courseId) {
    if (body.batch_id === undefined || body.batch_id === null || body.batch_id === '') return null;
    const batch = await repository.findBatch(integer(body.batch_id, 'Batch'), true);
    if (!batch || batch.status !== 'Active') fail(400, 'Choose an active batch.');
    if (batch.course_id !== courseId) fail(400, 'The batch must belong to the selected course.');
    if (!await repository.findTrainer(batch.trainer_id)) fail(400, 'The batch trainer is inactive. Ask an administrator to update the batch.');
    if (Number((await repository.countMembers(batch.id)).count) >= batch.capacity) fail(409, 'This batch is full. Choose another batch.');
    return batch;
}
export async function addStudent(input) {
    const enrolmentId = integer(input.body.enrolment_id, 'Enrolment');
    return transaction(async () => {
        const current = await repository.findEnrolment(enrolmentId);
        if (!current || !current.active) fail(404, 'Active student enrolment not found.');
        if (current.enrolment_status === 'Transferred') fail(409, 'Transferred enrolments cannot be assigned to a batch.');
        if (current.enrolment_status !== 'Active') fail(409, 'Only active enrolments can be assigned to a batch.');
        if (current.batch_id === integer(input.params.id, 'Batch')) fail(409, 'This student is already in the batch.');
        const batch = await admissionBatch({ batch_id: input.params.id }, current.course_id);
        const before = await repository.findEnrolment(enrolmentId, true);
        if (!before || !before.active || before.course_id !== batch.course_id) fail(409, 'The enrolment changed. Refresh and try again.');
        if (before.enrolment_status === 'Transferred') fail(409, 'The enrolment was transferred. Refresh and try again.');
        if (before.enrolment_status !== 'Active') fail(409, 'The enrolment is inactive. Refresh and try again.');
        if (before.batch_id === batch.id) fail(409, 'This student is already in the batch.');
        await repository.attachEnrolment(enrolmentId, batch, batchTiming(batch));
        await recordAudit(input.user, 'Student assigned to batch', 'enrolment', enrolmentId, { before });
        return { ok: true };
    });
}
