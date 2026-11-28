# Individual trainer assignment

Only authorised administrators may change an individual enrolment's trainer.
The student account and enrolment must both be active. Transferred/cancelled
enrolments are rejected, including requests from an outdated browser.

In Learning tasks → Students & trainers, choose a trainer, one or more class
days and start/end times in IST. The backend normalises days, requires valid
HH:mm times and requires the end to be later on the same day. It stores the
structured schedule and derives the existing display field `batch_timing`.

Trainer scheduling is serialized using the same trainer-row lock as batch
creation/editing, followed by an enrolment row lock for individual assignments.
All eligibility checks run after that lock. Shared-batch enrolments are rejected
here and must be managed through Batches. A guarded UPDATE is checked before
recording an audit event. Existing learning tasks retain their original trainer.

Both batch saves and individual assignments check overlapping active batch
classes and active individual enrolments on common weekdays. A 09:00–11:00
class conflicts with 10:00–12:00, but allows 11:00–13:00. These recurring schedules
remain reserved while active; there is no automatic end date or rescheduling.

Moving an individual enrolment into a batch clears the individual timing fields
and applies the batch timetable. It does not modify old tasks or payments.

## Existing schedules

The migration preserves old free-text `batch_timing` values; it does not guess
weekdays or times. Admin must re-enter those schedules using the new controls
before they can participate in conflict checks. The form displays the previous
timing and explains this limitation. Review those legacy commitments when
planning new classes until they have all been converted.

## Deployment

Apply `npm run prisma:deploy` in backend, regenerate Prisma Client, build and
restart the backend. Deploy/build the matching frontend. Migration
`20261127120000_individual_trainer_schedule` only adds schedule fields, a check
constraint and an index. No reset or seed is required.
