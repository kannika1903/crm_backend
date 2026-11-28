// @ts-nocheck
import * as repository from './courses.repository.js';

import { transaction } from '../../database/db.js';

import { fail, str, integer } from '../../shared/validation.js';

import { recordAudit as audit } from '../audit/audit.service.js';

export async function createCourse(input) {
    const name = str(input.body.name, 'Course name', 100), category = str(input.body.category, 'Category', 100);
    const duration = str(input.body.duration, 'Duration', 100), fee = integer(input.body.fee, 'Course fee');
    const gstRate = integer(input.body.gst_rate ?? 18, 'GST rate', 0, 18);
    if (![0,18].includes(gstRate)) fail(400, 'Choose 18% GST inclusive or no GST breakdown.');
    await transaction(async () => {
        const result = (await repository.insertCourse(name, category, duration, fee, gstRate));
        await audit(input.user, 'Course created', 'course', Number(result.id));
    });
    return { ok: true };
}
export async function updateCourse(input) {
    const id = integer(input.params.id, 'Course');
    const before = (await repository.findCourse(id));
    if (!before)
        fail(404, 'Course not found.');
    const name = str(input.body.name, 'Course name', 100), category = str(input.body.category, 'Category', 100);
    const duration = str(input.body.duration, 'Duration', 100), fee = integer(input.body.fee, 'Course fee');
    const gstRate = integer(input.body.gst_rate ?? before.gst_rate ?? 18, 'GST rate', 0, 18);
    if (![0,18].includes(gstRate)) fail(400, 'Choose 18% GST inclusive or no GST breakdown.');
    await transaction(async () => {
        (await repository.updateCourse(name, category, duration, fee, gstRate, id));
        await audit(input.user, 'Course updated', 'course', id, { before });
    });
    return { ok: true };
}
