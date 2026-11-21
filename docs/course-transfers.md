# Course transfers (no cash refunds)

Apply migrations before restarting the backend. New course_transfers records use
RLS with no public policies. Existing enrolments default to Active.

Administrator → Students → Transfer course: select another course and an active,
available scheduled batch, agreed fee, approved credit and required reason.
Saving is final: the old enrolment becomes Transferred, the unpaid remainder is
not collected, the active batch seat is released, and a new Active enrolment is
created for the same student and original counsellor. The old batch link is kept
for history but no longer counts as occupied. Student account, receipts,
attendance, submissions and progress history are not deleted.

Credit may be zero, partial or full, but cannot exceed old cash plus incoming
credit minus outgoing credit, or the new fee. Unapproved funds remain retained
on the old course; this workflow provides no reusable wallet or refunds.
A source enrolment may transfer once. Future transfers from the new enrolment
can carry forward its incoming credit plus subsequent payments. No new cash
payment is created by a transfer. Transfers have their own ledger and audit.

Outstanding collection excludes Transferred enrolments. Cash collected counts
actual payments only. New receipts include incoming transfer credit in the
settled balance, explicitly labelled as credit; old receipts stay unchanged.

Only administrators can approve transfers. Students view their own history;
counsellors see history for their assigned enrolments. Transferred enrolments
cannot accept payments, batch assignment, new tasks/messages or new attendance.
Existing attendance may still be corrected. Old learning tasks remain stored;
direct access is read only. No undo/delete endpoint is provided.

Batch locks enforce capacity; student and source enrolment locks serialize
approvals against duplicate requests and payments. All transfer writes and
audit records commit in one transaction, or all roll back.
