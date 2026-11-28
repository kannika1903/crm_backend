import { db } from '../../database/db.js';
import { fail, str } from '../../shared/validation.js';
import { overlappingTrainerBatches } from './batches.repository.js';

export const CLASS_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export function trainingSchedule(body: { class_days?: unknown; start_time?: unknown; end_time?: unknown }) {
    const entered = Array.isArray(body.class_days) ? body.class_days : typeof body.class_days === 'string' ? body.class_days.split(',') : [];
    const selected = entered.map(value => typeof value === 'string' ? CLASS_DAYS.find(day => day.toLowerCase() === value.trim().toLowerCase()) : undefined);
    if (!selected.length || selected.some(value => !value) || new Set(selected).size !== selected.length) fail(400, 'Choose one or more unique class days.');
    const start = str(body.start_time, 'Start time (IST)', 5), end = str(body.end_time, 'End time (IST)', 5);
    if (![start, end].every(value => /^([01]\d|2[0-3]):[0-5]\d$/.test(value)) || start >= end) fail(400, 'End time must be later than start time on the same day.');
    return { class_days: CLASS_DAYS.filter(day => selected.includes(day)).join(', '), start_time: start, end_time: end };
}

// Both callers first lock the trainer row, serializing batch and individual schedules.
export async function assertTrainerAvailable(trainerId: number, schedule: { class_days: string; start_time: string; end_time: string }, excludedBatch = 0, excludedEnrolment = 0) {
    const days = new Set(schedule.class_days.split(', '));
    const batches = await overlappingTrainerBatches(trainerId, schedule.start_time, schedule.end_time, excludedBatch);
    const batch = batches.find(row => row.class_days.split(',').some((day: string) => days.has(day.trim())));
    if (batch) fail(409, `Trainer already has an overlapping class in "${batch.name}" (${batch.class_days}, ${batch.start_time}–${batch.end_time} IST). Choose another trainer, day or time.`);
    const individual = await db.all(`SELECT e.id,e.class_days,e.start_time,e.end_time,u.name student
      FROM enrolments e JOIN users u ON u.id=e.student_id
      WHERE e.trainer_id=? AND e.batch_id IS NULL AND e.enrolment_status='Active' AND u.active=1
      AND e.id<>? AND e.start_time<>'' AND e.start_time<? AND e.end_time>? ORDER BY e.id`,
    trainerId, excludedEnrolment, schedule.end_time, schedule.start_time);
    const conflict = individual.find(row => row.class_days.split(',').some((day: string) => days.has(day.trim())));
    if (conflict) fail(409, `Trainer already has overlapping individual training for ${conflict.student} (${conflict.class_days}, ${conflict.start_time}–${conflict.end_time} IST). Choose another trainer, day or time.`);
}
