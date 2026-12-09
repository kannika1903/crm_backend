# Online placement readiness

Apply migrations before restarting the updated backend. New profile and
notification tables have RLS enabled with no public policies. Private PDF resumes
are served only through authenticated, ownership-checked backend routes.

## Workflow

1. Student → My placement profile → View placement profile → Edit / submit.
   Save skills, an optional HTTPS GitHub/live project link, and one PDF resume
   (maximum 5 MB) as a draft. Empty upload keeps the existing resume.
2. Assigned trainer updates normal course progress to 100%, then opens
   Placements → View placement profile → Record training results. Review the
   online project, set Approved, enter assessment score (0–100), mark Passed,
   and confirm completion. Scores do not automatically determine pass/fail;
   the institute's trainer makes that decision.
3. Student submits the completed profile for placement review. Submission
   requires trainer-confirmed completion, skills and a resume. The profile
   becomes Awaiting review and placement reviewers receive in-app updates.
4. Placement Officer → Placements → View placement profile → Review readiness.
   Download the resume and check skills/results. Use Schedule mock interview,
   conduct the interview online, then Mark completed and record its actual
   result and feedback. The readiness form does not accept a manual mock result.
5. Use Changes required or Not ready with feedback. Student sees the update,
   corrects the draft and resubmits. Mark Ready for placement only after a
   submitted complete profile and the latest recorded mock interview marked
   Completed with a Passed result. An absent, scheduled, cancelled, no-show or
   failed interview cannot qualify. Earlier profile reviews can still request
   changes or mark Not ready. Reviewer and date
   are saved. Ready is not Placed; job openings and interviews are a later phase.

Profiles belong to individual course enrolments. Students read/edit only their
own resume/skills/project link; trainers read only assigned profiles and write
training results; placement officers and administrators review readiness.
Counsellors, finance and marketing have no placement profile or resume access.
Transferred enrolments remain visible as read-only history. No payments or
financial data are returned by placement APIs.

Student edits withdraw readiness approval. A changed project link also clears
the project approval/trainer confirmation; save a draft, get trainer review,
then resubmit. Updated trainer results require another submission/review.
A database trigger invalidates readiness/confirmation if progress drops below
100%, the trainer changes, or the enrolment is transferred. Revision checks
reject stale forms. Profile writes, audit and notifications are transactional.

Placement updates appear on the placement page and a navigation unread badge.
Updates poll every 30 seconds while the app is visible. Mark read affects only
the signed-in recipient. Review feedback is deliberately student-visible; do
not use it for confidential internal notes.

## Company application fee clearance

Mock interviews and readiness review do not require full payment. Company
applications and transitions to Interview scheduled require a zero outstanding
balance on that application's course enrolment. Existing transfer credit counts
towards settlement; GST is already included in the agreed fee, not added again.
The backend checks the balance under the same enrolment lock as payment recording.
Readiness and fee clearance remain separate; trainer views do not expose balances.
When readiness is first approved, the student receives a course-specific clearance
or outstanding-fee notification. A final payment made while Ready sends clearance.
Duplicate identical notifications are suppressed even after being read. Notifications
link to Fees & payments. This change adds no database migration and sends no bulk
notifications for historical Ready profiles.
