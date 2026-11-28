# Mock interview scheduling

Placement staff and administrators open Placement, view a submitted student profile,
and choose Schedule mock interview. Enter the date, start/end times (IST), an active
placement officer/administrator or the assigned trainer, an actual HTTPS joining
link created separately in Google Meet or Zoom, and preparation instructions.

Schedule and notify saves a separate interview record and CRM notifications for the
student and interviewer, then attempts a student invitation through the existing
Gmail API settings. Gmail acceptance is not proof of inbox delivery. Failed or
unconfirmed email status stays visible to staff; the schedule remains saved. No
automatic email retry occurs. Check Gmail Sent before sending an invitation manually.
A repeated submission of the same form reuses its request key and never sends twice.

Students find the date/time, interviewer, instructions and Join interview link in
My placement profile. Assigned trainers can view the same schedule in Placement.
Scheduling does not create a Google/Zoom meeting or calendar event, and no automatic
reminders or rescheduling are included. New bookings must be in the
future, with no student/interviewer overlap against other mock interviews. Existing
class/batch schedules are not part of this availability check.

Conduct the interview first, then use Review readiness to save the actual mock
result and feedback. Scheduling never marks a student Passed or Ready automatically.

## Deploy

Push both repositories and deploy their updated code. Apply the backend migration
20261124150000_placement_mock_interviews to the DATABASE_URL used by the backend:

    npm run prisma:deploy
    npm run prisma:generate
    npm run build

The new table uses RLS with no public policies. Existing Gmail OAuth environment
variables remain backend-only. Do not expose Supabase credentials to the browser.
No real email is sent by the automated tests.

## Interview outcomes

Scheduled interviews have Mark completed, Mark no-show and Cancel interview actions
for placement staff/administrators. The assigned interviewer can also update an
interview if they are the currently assigned trainer. Students cannot change status.
Completion requires Passed or Needs practice and feedback, and cannot be recorded
before the scheduled start. No-show requires the end time to have passed. All status
updates require a reason/feedback and are final. A new interview can be scheduled
for a retake; previous attempts remain visible.

Students see status, result, feedback, who confirmed it and when. CRM notifications
are saved on updates. Outcome updates do not send another email. Cancelled slots
are released; availability checks only consider Scheduled interviews.

Readiness remains a separate decision. If scheduled interviews exist, the latest
interview must be Completed and Passed for readiness approval; staff cannot override
its result in Review readiness. Legacy profiles without scheduled interviews retain
the existing manual mock-result fields. Existing Ready approval is withdrawn on an
outcome change, requiring another readiness review.

Apply migration 20261124170000_mock_interview_outcomes with npm run prisma:deploy.

## After confirmed placement

Once an enrolment is Placed, its placement preparation is read only. Students cannot
edit/submit that course profile, trainers cannot alter its placement training results,
and staff cannot schedule another mock, change an interview outcome or review readiness.
The API rejects these requests even from an older browser tab. Resume downloads and
existing profiles, interview results and joining/application history remain accessible.
This restriction is per course enrolment; other courses for the same student continue
normally. Placed enrolments are excluded from new application candidates and cannot
start a new job application. Existing application history is retained.
No database migration is required for this rule. Deploy both backend and frontend.
