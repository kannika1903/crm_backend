# Shared batches

Active batches cannot share a trainer on overlapping times and common weekdays.
They also check active individual schedules saved through Students & trainers.
This applies to creation, edits, trainer changes and reactivation. Adjacent times
(09:00–11:00 followed by 11:00–13:00) are allowed. Scheduling locks the trainer row
before checking conflicts so concurrent saves cannot double-book that trainer.
Completed batches do not reserve time. Since batches have no end date, active
weekly schedules are treated as ongoing even if their start dates differ; mark
the earlier batch Completed before reusing its slot. Existing conflicting batches
are not automatically changed; adjust their trainer, days or times manually.

## Attendance

After applying migrations, trainers open Batches → Mark attendance. Administrators
use Attendance on any batch. Select the actual class date, load the register,
choose Present, Absent or Leave for every displayed student, and save.
Completed batches are read only. Future dates and dates before batch/student
start dates are rejected. Unmarked classes do not count as absences.
Both loading and saving a register are blocked until that class date's batch
start time in IST (UTC+05:30). Attendance opens exactly at the start time and
remains available afterward, including on later days. No migration is needed
for this time validation.

There is one record per batch, enrolment and class date. Saving again updates that
record; changed statuses are audited with the actor, timestamp and before/after
status. Historical marked students stay in the register if moved to another batch.
Counsellors cannot access attendance. Trainers can only access their current batches.
Students see their own course attendance in My courses. Percentage is Present
divided by all marked classes, including Absent and Leave. This version supports
one class per batch per calendar day; it does not generate scheduled sessions.

Apply the additive migration before starting the updated backend:

```powershell
npm run prisma:deploy
npm run build
npm start
```

Existing enrolments retain their batch names, trainer assignments and schedules.
They have a null `batch_id` until an administrator assigns them to a shared batch.
No existing student data is automatically merged or renamed.

## Workflow

1. Administrator: open Batches, create a batch, select an active Trainer, enter its
   course, start date, comma-separated weekday names, times in IST and capacity.
2. Admin or counsellor: choose the course and a scheduled batch when enrolling a
   student. Full/completed batches are unavailable. The server validates the
   course, capacity and trainer again inside the admission transaction.
3. Administrator: use Assign student to move an existing enrolment into a batch
   for the same course. Admission fees and payments are preserved.
4. Trainer: open My batches to review only assigned batches and their students.
   Students see their batch, assigned trainer and schedule in their course card.
5. Administrator: edit the batch to update its shared trainer and timetable, or
   mark it Completed to stop admissions. Existing tasks retain their original
   trainer and submission history. Trainer assignment for shared-batch members is
   managed from Batches instead of the individual Students & trainers action.

Counsellors can view batch metadata and their own students within each batch.
Only administrators with Batches write permission can create, edit or move
students. No batch deletion endpoint is provided.

Capacity counts all linked enrolments. A batch-row lock serializes admissions;
a unique database constraint prevents two enrolments for the same student in the
same batch. A batch with students cannot change its course or reduce its capacity
below its enrolment count. Existing custom-schedule admissions continue to work.
