# Job openings and student applications

Placement staff and administrators open Placement > Jobs & applications. Create a
job with company, role, skills, location, work mode, deadline and description. Jobs
can be closed without deleting existing applications. Company/role cannot be changed
once applications exist; create another opening for a different company or role.

Record application lists students with active enrolments and current approved
placement profiles. The backend rechecks completion, assessment, resume, skills and
latest mock result. Staff must confirm the student's agreement and record how it was
obtained. The same student cannot be added twice to one job, including via another
course enrolment. This records an application; it does not send a resume or apply on
an employer portal. Staff handle employer submission separately.

Each application has its own status, notes and immutable status history:
Applied > Shortlisted > Interview scheduled > Offered > Joined.
Rejected/Withdrawn are available before an offer; Offered supports Offer declined
or Withdrawn. Final statuses cannot be reopened. Updates require the latest revision.
Notes and status history are visible to the student. Student reads are restricted
to their own applications; trainers cannot manage jobs or applications.

Joined requires a real joining date (not future or before application) and explicit
staff confirmation. Only Joined marks that course enrolment Placed. An offer is not
a placement. Other applications retain independent results. Student CRM notifications
are created on submission and status changes. No new emails are sent automatically.

Company interview status tracking is included; detailed company meeting scheduling,
job-board integration and automatic resume delivery are not included.

Apply migration 20261125140000_placement_jobs using npm run prisma:deploy, then deploy
updated backend/frontend. Tables have RLS enabled without public-access policies.
