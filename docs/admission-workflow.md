# Admission workflow

Admin creates a lead and assigns a counsellor. The counsellor follows up and uses
Convert lead to create a deal. After admission is agreed, authorised staff set
the deal to Closed won and use Enrol student from the deal.

The lead page no longer offers direct enrolment. Its legacy POST
`/api/leads/:id/enrol` returns 409 with instructions for the deal workflow after
checking access to the lead. Existing student accounts, enrolments and payments
are preserved. Closed won records an admission agreement, not full payment.

Deploy both frontend and backend. No database migration is required.
