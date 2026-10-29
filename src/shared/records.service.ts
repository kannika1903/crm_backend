// @ts-nocheck
import * as repository from './records.repository.js';

import { integer, fail } from './validation.js';
export async function counsellor(value) {
    const id = integer(value, 'Counsellor');
    if (!(await repository.findActiveCounsellor(id)))
        fail(400, 'Select an active staff owner.');
    return id;
}
export async function course(value) {
    const id = integer(value, 'Course');
    if (!(await repository.findCourse(id)))
        fail(400, 'Course not found.');
    return id;
}
export async function ownedLead(input) {
    const row = (await repository.findLeadWithConversion(integer(input.params.id, 'Lead')));
    if (!row || (input.user.role !== 'admin' && row.counsellor_id !== input.user.id))
        fail(404, 'Lead not found.');
    return row;
}
