import { fail } from '../../shared/validation.js';

export function requireOpenPlacement(enrolment: { placement?: string }) {
    if (enrolment.placement === 'Placed') {
        fail(409, 'Placement is complete for this course. Preparation records are read only.');
    }
}
