# Batch course delivery

Course delivery tracks the trainer's syllabus delivery separately from each student's assignments, progress and assessment. It does not include payroll or certificates.

1. Admin opens **Course delivery**, selects a batch and prepares its teaching plan. Planned weeks automatically fill from the selected course's catalogue duration when written as whole weeks (for example `12 weeks`). Admin may adjust this batch's weeks without changing the course. Other duration formats require an explicit weekly value rather than an estimated conversion. Existing saved plans keep their duration even if the catalogue changes. Enter syllabus lines such as `1 | HTML`. Each planned week needs at least one topic. Dates derive from the batch start date.
2. The assigned trainer opens that batch and submits weekly reports with classes conducted, topics delivered and notes. Reports immediately appear as **Submitted** for admin. Weekly approval is not required. Class counts are self-reported; attendance remains separate.
3. Topics may be delivered earlier than their planned week. Each topic is counted once. Reports can be updated until final completion is requested. The plan cannot be rewritten after reporting starts.
4. After all topics are reported delivered, the trainer requests completion with the actual completion date and explanation. This freezes reporting while admin reviews.
5. Admin reviews the syllabus and reports, then approves or requests corrections. Corrections reopen reporting. Approval completes batch teaching and closes the batch to new admissions. Student learning results are unchanged.

Example: a 12-week plan has its entire syllabus delivered by the end of Week 10. Approved delivery shows **100%**, **10 actual weeks**, **0 pending topics**, **14 days saved** and **Completed early**. The unused two weeks are not unfinished work.

Admin and trainer dashboards show delivery summaries and a link to Course delivery. Students see summaries only for their active enrolled batches, without access to raw trainer reports.

## Database setup

Deploy the migration files with `npm run prisma:deploy` from backend before using this feature. Generate the Prisma client with `npm run prisma:generate`, build and restart the backend. Do not reset or reseed a live database.

The four new tables have RLS enabled without public policies. Access goes through the authenticated CRM backend. Updates lock the batch row and check revisions to reject stale concurrent edits.
