# Vell Infotech CRM — Features and user guide

Prepared: 9 December 2026. Audience: administrators, counsellors, trainers, students and placement staff.

This guide describes the current local project. Features appear on the live website only after the matching code and required migrations are deployed. Navigation depends on the account's assigned access profile. All names, amounts and dates below are examples; reading this guide does not create records.

## Contents

1. [Project purpose and technology](#1-project-purpose-and-technology)
2. [Accounts and permissions](#2-accounts-and-permissions)
3. [Feature list](#3-feature-list)
4. [Initial administrator setup](#4-initial-administrator-setup)
5. [Enquiry to admission](#5-enquiry-to-admission)
6. [Payments, GST and receipts](#6-payments-gst-and-receipts)
7. [Batches, trainers and attendance](#7-batches-trainers-and-attendance)
8. [Weekly teaching delivery](#8-weekly-teaching-delivery)
9. [Student learning and communication](#9-student-learning-and-communication)
10. [Placement preparation and mock interviews](#10-placement-preparation-and-mock-interviews)
11. [Fee clearance and company applications](#11-fee-clearance-and-company-applications)
12. [Course transfers](#12-course-transfers)
13. [Daily work by role](#13-daily-work-by-role)
14. [Reports and activity history](#14-reports-and-activity-history)
15. [Troubleshooting and operational boundaries](#15-troubleshooting-and-operational-boundaries)
16. [End-to-end acceptance checklist](#16-end-to-end-acceptance-checklist)
17. [Project folder structure](#17-project-folder-structure)
18. [Start-to-end workflow for all five roles](#18-start-to-end-workflow-for-all-five-roles)

## 1. Project purpose and technology

The CRM connects course enquiries, admission, student accounts, training, payments and placement tracking for Vell Infotech. It primarily supports online training; meeting links come from the chosen external meeting provider.

| Layer | Technology / responsibility |
| --- | --- |
| Frontend | React with JavaScript/JSX, Vite, CSS; screens, forms and API requests |
| Backend | Node.js, Express and TypeScript; validation, permissions and business rules |
| Database | PostgreSQL hosted on Supabase, accessed through Prisma and SQL repositories |
| Email | Gmail API with OAuth; authorised company sender |
| Hosting | Separate frontend and backend services on Render |
| Testing | Backend Node tests, frontend Vitest/React tests, lint and build checks |

Folders organise the application; role permissions and record ownership determine who can use each feature. A company CRM deployment does not by itself prove support for multiple isolated SaaS tenants.

## 2. Accounts and permissions

Use separate accounts for each person. Do not share the administrator login with all staff.

| Account / access profile | Main responsibilities |
| --- | --- |
| Administrator | Staff access, catalogue, leads/deals oversight, batches, enrolments, transfers, payments, delivery approval and permitted placement work |
| Counsellor | Assigned enquiries, follow-ups, lead conversion, deals, admissions and permitted payments for assigned students |
| Trainer | Assigned batches/students, attendance, learning tasks, student progress, teaching reports and training confirmation |
| Student | Own courses, tasks, submissions, messages, attendance, payments, placement profile, interview schedule and applications |
| Placement officer | Placement profile review, mock interviews, readiness, job openings and application tracking |

The database's broad role and the access profile work together. A trainer may have a technical role named counsellor, but a trainer access profile; that does not grant ordinary sales access.

Admin/counsellor navigation intentionally excludes some legacy screens such as Contacts and Accounts. Trainer/student Messages are separate from placement notifications; administrators do not have that messaging workspace.

## 3. Feature list

| Area | Features implemented in the project |
| --- | --- |
| Login and access | Email/password login, session cookies, permission checks, account activation and staff password reset |
| Navigation | Collapsible sidebar groups, role-based links, record navigation and guides |
| Enquiries | Manual leads, course enquiry entry, owner assignment, status/source filters and follow-up dates |
| Website enquiries | Authenticated server-to-server intake, duplicate submission protection and course mapping; external website integration requires separate configuration/deployment |
| Sales | Lead conversion, deals, stage changes, Closed won admission and protection of enrolled deals |
| Activities | Tasks, meetings, calls, notes and follow-up queues |
| Recorded demos | Store a recording link, attempt a Gmail email and retain delivery history/status |
| Admissions | Create or link student accounts, agreed course fee, batch assignment and optional initial payment |
| Training | Shared batches, trainer assignment, timetable conflict checks, capacity, attendance and individual student progress |
| Delivery | Batch weekly syllabus plan, trainer reports and final admin completion approval |
| Learning | Trainer assignments, student submissions, review and course-specific learning history |
| Communication | Trainer/student messages, attachments, replies and read information; separate placement notifications |
| Finance | Recorded payments, outstanding balances, GST-inclusive breakdowns and downloadable receipts |
| Transfers | Administrator-approved course transfer with retained history and approved non-cash credit |
| Placement preparation | Resume/skills profile, trainer results, profile submission, mock interview and readiness review |
| Recruitment | Job openings, consent-based application recording, status history and confirmed joining |
| Fee clearance | Separate course-balance check before company applications/interview scheduling and student notifications |
| Oversight | Reports, forecasts, business activity log and profile maintenance |

## 4. Initial administrator setup

1. Sign in with the real administrator account.
2. Open **Team & access**. Create the required counsellor, trainer and placement staff accounts with suitable permissions.
3. Open **Course catalogue**. Add each course and its actual duration and standard fee.
4. Configure each new course's GST option correctly. An inclusive fee already contains the GST amount.
5. Open **Batches**. Create the timetable, assign a trainer and set seat capacity.
6. Open **Course delivery** and prepare the batch's weekly syllabus plan.
7. Verify that each staff member sees the appropriate workspace.

### Important course and batch fields

| Field | Meaning | Example |
| --- | --- | --- |
| Course name | Course being sold and taught | Python Development |
| Category | Catalogue grouping | Programming |
| Duration | Standard course duration | 10 weeks |
| Standard fee | Catalogue price; actual agreed fee is saved on admission | ₹45,000 |
| GST option | Included tax rate for new enrolments | 18% included |
| Batch name | Specific class group | Python Weekend |
| Trainer | Staff member responsible for that group | Kalai |
| Start date | First batch date | 12 December 2026 |
| Class days and times | Recurring timetable in IST | Saturday/Sunday, 09:00–11:00 |
| Capacity | Maximum active seats | 20 |

Changing a catalogue price or duration does not automatically rewrite existing enrolment fees or saved delivery plans.

## 5. Enquiry to admission

Example: Mathi enquires about Python. Divya is the assigned counsellor.

1. Admin opens **Leads → Create lead**, or creates an enquiry from the course catalogue.
2. Enter the person's name, contact details, course, lead source and required form fields.
3. Set the initial status, for example **Not contacted**, and assign **Divya** as record owner.
4. Divya opens the assigned lead, contacts Mathi and records a note.
5. Update the lead status and next follow-up date as the conversation progresses.
6. If useful, choose **Share recorded demo**, enter an actual recording URL and send it to the lead's saved email address.
7. When the enquiry qualifies, use **Convert lead** to create the connected deal. Review the assigned owner and deal details before saving.
8. Track the admission discussion in **Deals**. The amount represents the agreed/expected admission value, not money already received.
9. When Mathi agrees to join, authorised staff mark the deal **Closed won**.
10. From that deal, click **Enrol student**. Save the admission form.
11. Check the created enrolment in **Students**, then verify its batch, trainer and financial details.

**Closed won means admission was agreed. It does not mean the course fee was paid in full.** Direct enrolment from the lead page is not the current workflow. An enrolled deal should show its existing admission rather than invite a duplicate enrolment.

### Admission form

| Field | Purpose | Example |
| --- | --- | --- |
| Course | Course the learner will join | Python Development |
| Batch / schedule | Scheduled class group | Python Weekend |
| Start date | Learner's course start | 12 December 2026 |
| Agreed course fee | Total agreed amount for this enrolment | ₹45,000 including configured GST |
| Temporary password | For a newly created student account; follow the form's password requirements | Share privately |
| Initial payment | Optional funds already received | ₹10,000 |
| Payment method/reference | Actual payment details when initial payment is entered | UPI and transaction reference |

An existing student account may be linked instead of creating another account. Reusing an account does not replace its password. Different course enrolments retain their own fees and progress.

### Tasks, meetings and calls

These are CRM work records. Example: Divya creates a call activity titled “Discuss Python weekend batch”, relates it to Mathi's lead, selects a due date/time, owner and priority, and adds notes.

Complete the activity after doing the work. Separately update the lead's status and next follow-up. Assign an activity only to someone who can access its related record. Recording a meeting/call does not itself place a call or create an external meeting.

### Website enquiries

The company website and CRM have separate administrator logins. Changing an admin URL does not transfer enquiries. The website backend must save its enquiry and send it to the CRM intake endpoint using the configured private integration key. The prepared website integration includes queued delivery and retry handling; it must be configured on the website service too. Confirm an actual test submission appears in both systems before relying on it.

## 6. Payments, GST and receipts

1. Open **Fees & payments** and locate the correct course enrolment.
2. Verify the payment outside the CRM using the company's normal process.
3. Authorised staff record the amount, payment method and transaction reference.
4. Confirm that payment history and the outstanding balance update.
5. Download the payment receipt for that transaction.

This screen records funds already received. It is not an online payment gateway.

### Example: ₹45,000 fee including 18% GST

| Payment | Previously paid | Current payment | Total paid | Balance |
| --- | ---: | ---: | ---: | ---: |
| First | ₹0 | ₹10,000 | ₹10,000 | ₹35,000 |
| Second | ₹10,000 | ₹15,000 | ₹25,000 | ₹20,000 |
| Final | ₹25,000 | ₹20,000 | ₹45,000 | ₹0 |

For the final ₹20,000 payment, the current-payment table shows ₹16,949.15 before GST and ₹3,050.85 included GST. The course summary separately shows the previous ₹25,000. GST is not charged again on previous payments. Cumulative rounding keeps the complete ₹45,000 breakdown at ₹38,135.59 base plus ₹6,864.41 GST.

Receipts use the shared format across courses, with company details, receipt number, invoice reference, payer, payment date/method/reference, current-payment breakdown and course summary. A receipt acknowledges a payment; the invoice reference does not turn it into a statutory GST tax invoice. Formal tax invoicing remains a separate accounting responsibility.

Old enrolments preserved at GST rate 0 do not acquire a retrospective GST breakdown. New enrolments copy the course's configured GST rate when created. Transfer credit reduces the balance but is not a new cash receipt.

## 7. Batches, trainers and attendance

### Assigning students

Selecting a shared batch during admission automatically applies its trainer and timetable. You do not need to assign the same student again.

For an existing enrolment without the required batch, admin opens **Batches → Assign student**, selects the appropriate existing course enrolment and saves. This assigns the existing admission; it does not create a new fee or duplicate payment.

Trainer timetable checks reject overlapping active classes on the same weekdays. Adjacent slots such as 09:00–11:00 and 11:00–13:00 are allowed. Full/completed batches cannot accept new admissions. Shared-batch trainer changes belong on the batch; individual training uses structured days and start/end times. Transferred/inactive admissions are protected from new assignments.

### Marking attendance

1. Trainer opens their assigned batch and chooses **Mark attendance**; admin can use **Attendance**.
2. Choose the actual class date and load the register.
3. Attendance becomes available from the scheduled start time in IST.
4. Mark every displayed learner **Present**, **Absent** or **Leave** and save.
5. Students check their own attendance under their course information.

Future dates and dates before the applicable start dates are rejected. Unmarked classes do not count as absence. The register supports one batch class per calendar day. Attendance is a staff record, not automatic Meet/Zoom attendance detection.

## 8. Weekly teaching delivery

Teaching delivery measures what the trainer taught. Student learning progress measures what an individual student completed. They are separate.

Example: Java is planned for 12 weeks; Kalai finishes the whole syllabus in 10 weeks.

1. Admin opens **Course delivery**, selects the batch and creates its weekly topic plan.
2. Planned weeks default from a course duration expressed as whole weeks. Admin can adjust the batch's plan without changing the catalogue.
3. Include at least one topic per planned week. Example: weeks 1–2 basics, 3–4 object-oriented programming, 5–6 collections/exceptions, 7–8 SQL/JDBC, 9–10 application development, 11–12 project/assessment.
4. Each week, Kalai submits classes conducted, delivered topics and notes.
5. Reports immediately become **Submitted**. Admin does not approve each weekly report.
6. Topics can be completed early; each topic counts only once. The plan cannot be rewritten after reporting starts.
7. Once all topics are delivered, Kalai clicks **Request course completion**, enters the actual completion date and explains the early finish.
8. Admin compares the reports with the plan and approves, or requests corrections.
9. Approval completes batch teaching and closes it to new admissions. Corrections reopen reporting.

The summary can show planned 12 weeks, actual 10 weeks, syllabus 100%, pending topics 0 and **Completed early**. The two unused weeks are saved time, not pending lessons. Admin/trainer dashboards show delivery summaries; students see summaries for their active batches. Trainer salary is outside this feature.

## 9. Student learning and communication

### Assignments and progress

1. Assigned trainer opens **Learning tasks** and creates a task for the relevant learner/course.
2. Enter a clear title, instructions, due date and any supported learning files.
3. Student opens the task and submits the required work using the available submission fields.
4. Trainer reviews the work and records feedback/result using the task's review controls.
5. Trainer updates the student's course progress based on actual learning completion.
6. At the end, trainer reviews the project and assessment and confirms training from the placement profile.

Example task: “Python variables and conditions”. Instructions: “Write a program to accept a mark and print pass/fail; submit your code and a sample output.” A message saying “revise lesson one” is a reminder, not a task unless created in Learning tasks.

### Messages and notifications

Trainer/student Messages support course-related messages, available message types, supported attachments, replies and read information. Use the recipient/course selector to contact the intended student. A read indication means the CRM recorded the message as opened; it does not prove the student completed the work.

Placement notifications are separate status alerts: profile feedback, interview schedules/outcomes, applications and fee clearance. Opening an update marks it read through the related view. For sensitive internal observations, remember that review/application feedback may be student-visible.

## 10. Placement preparation and mock interviews

### Prepare and submit a profile

1. Student opens **My placement profile → View placement profile → Edit / submit**.
2. Save skills, a project link if available, and one PDF resume (maximum 5 MB) as a draft.
3. Assigned trainer sets learning progress to 100% after checking the work.
4. Trainer opens the placement profile and records project approval, assessment score/result and confirmed training completion.
5. Student submits the profile for placement review. Required training, skills and resume checks must pass.
6. Placement staff open **Placements → Placement profiles**, search for the student and view the profile.

Changing a reviewed project link invalidates the associated trainer confirmation. Save the change as a draft, obtain trainer review and resubmit. Editing an approved profile can withdraw readiness approval.

### Schedule, conduct and record the mock

1. Staff create a real Google Meet/Zoom meeting outside the CRM and copy the actual joining URL.
2. Open **Schedule mock interview** in the student's placement profile.
3. Select the date, start/end times in IST, interviewer, joining link and preparation instructions.
4. Save. The CRM saves the schedule and in-app notifications, then attempts a Gmail invitation.
5. Check the invitation email status; a failed email does not cancel the saved interview.
6. Student opens the interview schedule and uses **Join interview** at the agreed time.
7. After conducting the interview, staff click **Mark completed**, choose **Passed** or **Needs practice**, and record useful feedback.
8. Use **Mark no-show** when the student did not attend; use **Cancel interview** when the session was cancelled.

The CRM does not automatically detect attendance, create the external meeting or record a video. Staff must record the actual outcome. Opening a joining link does not mark the interview Completed.

### Review readiness

Staff can review early and choose **Changes required** or **Not ready**. To approve **Ready for placement**, the current profile must meet the training/resume/skills/project/assessment checks and the latest recorded mock must be **Completed + Passed**. A manually entered Passed value is not accepted as interview evidence. Scheduled, No-show, Cancelled and Needs practice outcomes do not qualify.

Ready means prepared for recruitment. It does not mean offered a job or placed.

## 11. Fee clearance and company applications

### Fee clearance example

Mathi's Python fee is ₹45,000. She has paid ₹30,000.

1. She can attend the institute's mock interview with ₹15,000 outstanding.
2. Staff can approve readiness after she meets the academic and mock requirements.
3. When readiness is approved, the student receives an outstanding-fee notification identifying Python and the ₹15,000 balance.
4. The placement profile shows **Fee clearance: Pending** separately from readiness. Trainer views do not expose the fee balance.
5. A company application is blocked by the backend while the balance is positive. The same check applies when scheduling a company interview through an application's status.
6. Admin records the final ₹15,000 against that enrolment.
7. The balance becomes ₹0; a student who is Ready receives the clearance notification.
8. Open **View fees & payments** from a fee notification to check the ledger.
9. Placement staff can now record a suitable company application, subject to the existing readiness and job checks.

The same course-specific balance includes approved transfer credit. GST is already inside the agreed fee. Duplicate identical fee notifications are suppressed, including after they are read. These updates are in-app notifications, not automatic payment emails. Existing historical Ready profiles are not bulk-notified merely by deploying this feature.

### Create a job and record an application

1. Placement staff open **Placements → Job openings → Create job opening**.
2. Enter company, role, required skills, location, work mode, application deadline, description and Open/Closed status.
3. Click **Record application** on the appropriate opening.
4. Select the correct student course enrolment. Check the student's readiness and fee clearance.
5. Obtain the student's permission to apply and share their profile. Confirm agreement in the form and describe how/when it was obtained.
6. Add an appropriate student-visible application note and save.
7. Submit the resume to the employer through the company's agreed external channel.

Recording an application does not automatically submit a resume to an employer or job portal. A student cannot be recorded twice for the same opening, even through another course enrolment.

### Application status workflow

| Status | When staff should use it |
| --- | --- |
| Applied | Application recorded, with student agreement |
| Shortlisted | Employer confirms shortlist |
| Interview scheduled | Employer interview arranged; course fees must be settled |
| Offered | Employer has issued an offer |
| Joined | Student actually joined; enter the real joining date and explicit confirmation |
| Rejected / Withdrawn / Offer declined | Use the available transition that matches the actual outcome |

Each application keeps its own status history and student-visible notes. Offered is not Placed. Confirmed **Joined** marks the linked course enrolment **Placed**, visible in student and staff profiles. Placement preparation controls become read only for that placed course; history remains accessible. Detailed company meeting scheduling is not part of the current company application tracker.

## 12. Course transfers

Example: Mathi paid ₹10,000 for Python but wants DevOps. The company provides no cash refund.

1. Admin opens **Students → Transfer course** for the Python enrolment.
2. Select DevOps and an appropriate available scheduled batch.
3. Review its automatically suggested course fee and enter the actual agreed fee.
4. Enter the approved transfer credit, for example ₹10,000, and the reason.
5. Review carefully and save: transfer is final through this workflow.
6. Python becomes **Transferred** and releases its active batch seat. Its learning, attendance and financial history remain.
7. DevOps has a new active enrolment. If its agreed fee is ₹40,000, ₹10,000 credit leaves ₹30,000 to settle.

Credit is administrator-approved, not an automatic refund or wallet. The system prevents credit above the eligible amount/new fee and duplicate transfer of a source enrolment. Record subsequent payments against the new course.

## 13. Daily work by role

| Role | Suggested daily sequence |
| --- | --- |
| Admin | Check dashboard → assign enquiries → review admissions and batch capacity → check financial records → review delivery completion requests → review important activity history |
| Counsellor | Open follow-ups → contact assigned leads → save notes/status/next date → share demos where useful → convert qualified enquiries → manage won admissions |
| Trainer | Check assigned timetable → conduct class → mark attendance → review submissions → update learning progress → submit weekly delivery report → confirm training results when earned |
| Student | Check course/tasks → attend scheduled class → submit work → read trainer feedback → check payments → prepare placement profile → attend mock → follow own applications |
| Placement officer | Check submitted profiles → review documents → schedule/conduct mocks → record outcomes → approve readiness → check fee clearance → manage jobs/applications → confirm actual joining |

## 14. Reports and activity history

**Reports:** use the available owner/date/status filters to review conversion, sources, stages and activities. Export the report where supported. Report date meaning varies: lead creation, expected deal closing and activity due dates are different measures.

**Forecasts:** estimate expected business from deal values/stages/closing dates. Weighted forecast is an estimate, not collected cash.

**Activity log:** administrators inspect important recorded business changes, actors, dates and available before/after details. It is a read-only history. The simplified business log intentionally excludes routine sign-in/sign-out noise.

**My profile:** update allowed personal/contact details. This does not change the account's role, login email or password. Use authorised account management for those changes.

## 15. Troubleshooting and operational boundaries

| Symptom | Meaning / first action |
| --- | --- |
| Request origin not allowed | Local/live frontend origin does not match backend configuration. Local PUBLIC_ORIGIN should match the actual local frontend; keep Render production configuration separate. |
| Login succeeds, workspace is 401 | Check browser session-cookie storage/sending, credentials configuration and deployment origins. It is not automatically an incorrect password. |
| Cannot reach Supabase | Check project availability, correct connection URI and network reachability; do not reset the database. |
| Database schema out of date | Apply the project's pending migrations against the intended database before running new code. Do not erase production records. |
| Gmail authorisation failed | OAuth token exchange failed. Check matching enabled client credentials and renew authorisation. Testing-mode Gmail refresh tokens have limited lifetime. |
| Interview email Failed | The schedule may still be saved. Refresh displays saved status; it does not resend an invitation. Current mock invitation UI has no retry action. |
| Email Unconfirmed | Check Gmail Sent before sending again, to avoid duplicate messages. |
| Invalid meeting link | Use the actual HTTPS joining URL, not the Meet/Zoom homepage. |
| Record changed | Refresh and reopen the form; another update changed its revision. |
| Trainer time conflict | Change trainer, weekday or time; do not bypass the timetable check. |
| Company application blocked by fees | Verify the correct enrolment's paid amount/approved credit and outstanding balance in Fees & payments. |

Deployment is separate from user work: backend build/generation does not itself apply migrations. Keep database credentials, Gmail secrets and refresh tokens in backend environment settings. The frontend API base URL is public configuration, not a place for secrets. Preserve the SPA fallback rewrite when using frontend routes. Do not rerun demo seeds or database reset scripts on live business data.

Features outside the current scope include trainer payroll, course certificates, automatic meeting/video recording, automatic online attendance, a payment gateway, automated employer resume submission and statutory GST invoicing. Website intake and Gmail require working external service configuration even when the CRM code is present.

## 16. End-to-end acceptance checklist

Use authorised test accounts and clearly labelled test data. Do not run destructive reset scripts for this checklist.

1. Create a course, trainer, counsellor, placement account and batch with a valid timetable.
2. Create Mathi's lead, assign Divya and verify record visibility.
3. Add a follow-up/activity, convert the lead and verify the deal owner.
4. Mark the deal Closed won, enrol once and confirm student access.
5. Record a partial payment; verify receipt, included GST and remaining balance.
6. Confirm automatic batch/trainer assignment; attempt an overlapping trainer schedule and verify rejection.
7. Mark attendance at an eligible class time; check the student's own register.
8. Create an assignment, submit as student and review as trainer.
9. Submit a weekly delivery report; verify it needs no weekly admin approval.
10. Complete the syllabus, request final delivery completion and review as admin.
11. Confirm the student's actual training/project/assessment; submit their resume profile.
12. Schedule and conduct a mock; save Completed + Passed. Verify Ready cannot be approved without a qualifying recorded mock.
13. Approve readiness with outstanding fees; check the student's fee notification and separate clearance display.
14. Try a company application with fees unpaid; verify rejection without a new application.
15. Record the final payment; check fee clearance notification and application success.
16. Progress the application through permitted statuses; confirm actual joining and verify Placed in both portals.
17. Check student ownership restrictions, trainer restrictions, placement history and relevant activity records.

## 17. Project folder structure

The workspace contains separate frontend and backend projects. Each has its own dependencies, commands and deployment. This is the main application structure; generated files and local integration bundles are omitted for clarity.

```text
crm/
├── frontend/
│   ├── public/                  Static images and other public assets
│   ├── src/
│   │   ├── main.jsx             React entry point
│   │   ├── App.jsx              App shell, navigation and page selection
│   │   ├── context.js           Shared workspace context
│   │   ├── pages/               Dashboard, CRM, batches, learning, placements
│   │   ├── components/          Shared forms, tables, modals and guides
│   │   ├── services/
│   │   │   ├── client.js        API URL, requests and session credentials
│   │   │   ├── auth.js          Login/logout API helpers
│   │   │   └── workspace.js     Workspace API helpers
│   │   ├── utils/               Formatting, validation and receipt helpers
│   │   └── styles/              Application and page CSS
│   ├── test/                    Frontend unit and React workflow tests
│   ├── index.html               HTML entry
│   ├── vite.config.js           Development proxy and production build
│   ├── vitest.config.js         React test configuration
│   ├── .env.example             Example public frontend configuration
│   └── package.json             Frontend scripts and dependencies
├── backend/
│   ├── src/
│   │   ├── server.ts            Starts the HTTP server
│   │   ├── app.ts               Express app and middleware/route mounting
│   │   ├── express.d.ts         Express request type extensions
│   │   ├── config/             Application configuration, including cookies
│   │   ├── database/           Database access, bootstrap and seed utilities
│   │   ├── middleware/         Authentication, access, origin and errors
│   │   ├── shared/             Common validation and reusable helpers
│   │   └── modules/            Business features listed below
│   ├── prisma/
│   │   ├── schema.prisma       Database models and datasource
│   │   └── migrations/         Versioned database changes
│   ├── scripts/                Maintenance and test utilities
│   ├── test/                   Backend tests
│   ├── docs/                   Technical documentation and this user guide
│   ├── .env.example            Example backend configuration without secrets
│   ├── tsconfig.json           TypeScript build configuration
│   └── package.json            Backend scripts and dependencies
└── docs/                       Workspace/integration documentation
```

### Backend business modules

| Folder under backend/src/modules | Responsibility |
| --- | --- |
| auth | Login, logout and session user |
| users | Staff/user account administration |
| profile | Personal profile details |
| leads | Enquiries, lead validation and lead operations |
| crm | Deals, related CRM records, activities and reporting |
| courses | Course catalogue |
| enrolments | Admission records, student links and enrolment operations |
| payments | Payment recording and balances |
| batches | Shared classes, schedules and attendance |
| delivery | Weekly teaching plan, reports and completion review |
| learning | Assignments, submissions and trainer/student communication |
| placements | Placement profiles, mocks, readiness, jobs, applications and fee clearance |
| recorded-demos | Recording shares and Gmail delivery |
| website-leads | Website enquiry intake |
| workspace | Data returned to the workspace/dashboard |
| audit | Business change history |

### Controller, service, repository and route responsibilities

Most modules use a feature-based structure. For example:

```text
modules/leads/
├── leads.routes.ts         Defines URLs, HTTP methods and route middleware
├── leads.controller.ts     Reads the HTTP request and sends the response
├── leads.service.ts        Applies the lead's business workflow
├── leads.repository.ts     Reads/writes database records
└── leads.validation.ts     Validates supported lead fields
```

Some features use additional validation or helper files. The codebase is not strictly uniform: some services also execute SQL directly. The folder names describe organisation; they are not a guarantee that every SQL call resides in a repository.

Example request journey:

1. Counsellor clicks Save in a lead form.
2. The React page calls the frontend API client.
3. The client sends an authenticated request to the backend `/api/...` route.
4. Middleware checks the session, origin and permissions.
5. The controller passes the input to the service.
6. The service validates the business rule and ownership, then accesses PostgreSQL through the repository/database layer.
7. The backend returns success or a useful error; the frontend updates the view.

Never edit `node_modules` to change business logic. `dist` contains generated production builds; edit `src`, then build again. Keep real database URLs, OAuth secrets and refresh tokens out of source control. Environment files are configuration, not user data stores.

## 18. Start-to-end workflow for all five roles

### Shared example and handovers

Mathi joins Python Development for ₹45,000 including the configured GST. Divya is the counsellor, Kalai is the trainer and Anu handles placement. The administrator prepares the catalogue and batch. Each person signs in using their own account.

The overall sequence is: prepare course/batch → create enquiry → follow up → convert to deal → agree admission → enrol → record payments → teach and track learning → confirm training → submit placement profile → conduct mock → review readiness → clear fees → record company application → confirm joining.

### A. Administrator: setup to oversight

1. **Sign in and prepare access.** In Team & access, create the counsellor, trainer and placement accounts with their correct access profiles. Student accounts are created/linked through admission.
2. **Prepare the course.** Create Python Development, its duration, fee and GST option in Course catalogue.
3. **Prepare the class.** Create Python Weekend with Kalai, a start date, weekdays, IST times and capacity. Fix any trainer conflict before saving.
4. **Prepare teaching delivery.** Create the weekly syllabus plan for that batch.
5. **Assign the enquiry.** Create Mathi's lead and choose Divya as record owner. Admin may oversee accessible sales records, but Divya remains responsible for the follow-up.
6. **Check admission.** Confirm the qualified lead was converted, the deal reflects the agreed admission and enrolment is created from Closed won. Authorised admin can perform these actions when necessary; it is not an exclusive counsellor-only workflow.
7. **Check enrolment and money.** Verify course, batch, agreed fee, student account and actual recorded payments. Record verified payments and download receipts as authorised.
8. **Monitor training.** Review attendance, student progress and submitted weekly teaching reports. Weekly reports do not require approval.
9. **Review final teaching completion.** Approve Kalai's final completion request or request corrections. Do not confuse batch delivery approval with Mathi's individual assessment result.
10. **Handle exceptions.** Correct batch assignments, arrange authorised account resets or approve a course transfer when required. Preserve historical records.
11. **Oversee placement.** Administrator can perform permitted placement work, including profile review and application tracking. Confirm fee clearance before company applications.
12. **Review outcomes.** Check actual company joining, reports and important activity records, then log out.

### B. Counsellor: enquiry to admitted learner

1. **Sign in and check assigned work.** Open Overview, Leads and Follow-ups. Locate Mathi's enquiry.
2. **Contact Mathi.** Discuss course content, class schedule, fee and admission interest.
3. **Record the conversation.** Add a note and update lead status and next follow-up. Create a call/task/meeting when there is a specific next action.
4. **Share a demo if needed.** Enter an actual recording URL and check the saved Gmail delivery status. Verify the video provider permits Mathi to view it.
5. **Convert the qualified enquiry.** Use Convert lead, review deal details and retain the appropriate owner.
6. **Track the admission decision.** Update the deal stage as the discussion progresses. Set Closed won only when admission is agreed.
7. **Enrol Mathi.** From the won deal, save the course, batch, start date, agreed fee and required new-account details. Enter an initial payment only if funds have actually been received.
8. **Verify admission.** Check the student/enrolment details; do not create a second enrolment for the same admission.
9. **Continue permitted support.** Check assigned student details and record verified payments where permissions allow. Escalate transfers and account/access changes to admin.
10. **Hand over training.** Kalai handles learning tasks, course progress and training confirmation. The counsellor should not mark learning results on behalf of the trainer.

### C. Trainer: assigned batch to training confirmation

1. **Sign in and check assigned students/batches.** Kalai sees the group assigned to him, rather than all company students.
2. **Review timetable and plan.** Check batch class times and the approved teaching plan before teaching.
3. **Conduct the online class.** Use the institute's actual meeting arrangements. CRM tracking does not automatically conduct or record the class.
4. **Mark attendance.** At or after the batch start time, load the correct date's register, mark each learner and save.
5. **Assign practice.** Create a Python task with clear instructions and a due date. Send course reminders through Messages when useful.
6. **Review submissions.** Read Mathi's work, record feedback and follow up on missing learning work.
7. **Update individual progress.** Enter progress based on Mathi's actual completion, not merely elapsed weeks.
8. **Submit weekly teaching reports.** Record delivered topics and classes. Reports are Submitted directly to admin; no weekly approval request is needed.
9. **Request final delivery completion.** When all planned topics are taught, provide the actual completion date and explanation. Wait for admin approval or corrections.
10. **Confirm Mathi's training results separately.** Review the project and assessment, update progress to 100% when earned, and record project approval, assessment outcome and training confirmation in the placement profile.
11. **Support corrections.** If the student's reviewed project changes, review the changed work and reconfirm when appropriate.
12. **Conduct an assigned mock if selected as interviewer.** Use the scheduled session and record its actual outcome through the permitted controls. Placement staff separately decide final readiness.

### D. Student: admission to company joining

1. **Receive account access securely.** Mathi signs in using the account created or linked during admission. Ask admin for help with access problems.
2. **Check course information.** Confirm Python, batch timetable, assigned trainer, recorded progress and fees.
3. **Attend training.** Join the institute's scheduled class and check recorded attendance for discrepancies.
4. **Complete tasks.** Read each task, submit the work before the deadline and respond to trainer feedback.
5. **Use messages appropriately.** Ask course questions and open trainer messages. Opening a message does not complete an assignment.
6. **Check payments.** Review recorded instalments and receipts. Report a missing payment to authorised staff; students cannot record their own payment as verified.
7. **Prepare the placement profile.** Save skills, a PDF resume and the relevant project link as a draft.
8. **Obtain training confirmation.** Finish the project and assessment so Kalai can confirm the actual results. A student cannot approve their own training.
9. **Submit for review.** Submit the completed placement profile after the required checks pass.
10. **Attend the mock.** Read the schedule/notification and join at the agreed time. Staff record Completed, No-show or Cancelled and the result.
11. **Act on feedback.** Correct the profile or practise again when asked. Staff can approve readiness only after the latest mock is Completed + Passed and all other requirements are met.
12. **Clear the course balance.** If ₹15,000 remains, read the fee-clearance notification, make payment through the company's normal channel and wait for staff to record it. Check that the correct course balance becomes ₹0.
13. **Agree to suitable applications.** Give permission for the specific job application/profile sharing. Placement staff record that agreement.
14. **Track My applications.** Follow each employer's status and instructions. An application or offer is not a guaranteed placement.
15. **Attend the company process and confirm actual joining.** Inform placement staff when joining is real. Their Joined update marks the linked course Placed; the history stays visible.

### E. Placement: submitted profile to confirmed placement

1. **Sign in and open Placement profiles.** Anu searches for Mathi's submitted course profile.
2. **Review training evidence.** Check confirmed completion, project approval, assessment, resume and skills. Ask for corrections if information is missing.
3. **Arrange a mock.** Create the external meeting first, then schedule it in the CRM with the actual link, IST date/time, interviewer and instructions.
4. **Check invitation delivery.** Verify in-app schedule and saved Gmail status. A failed email leaves the schedule intact; refreshing does not retry it.
5. **Conduct the mock.** Assess introduction, fundamentals and project explanation. Use the real interview performance as evidence.
6. **Save the outcome.** Mark Completed with Passed/Needs practice and useful feedback, or use No-show/Cancelled. Do not mark a session Completed merely because a link was opened.
7. **Review readiness.** Approve Ready only when current requirements pass. Otherwise choose Changes required/Not ready with clear feedback.
8. **Check fee clearance.** The profile can be Ready while fees are Pending. Mock/review remain allowed, but company applications and company Interview scheduled updates require a zero course balance.
9. **Create a suitable job.** Record company, role, skills, location, work mode, deadline and description. Close openings when no longer available.
10. **Confirm student agreement.** Discuss the opportunity and obtain permission to apply/share the profile. Record the agreement details.
11. **Record one application.** Select the correct course enrolment. The backend checks readiness, fee clearance, job validity and duplicate applications.
12. **Submit externally.** Send the resume or complete the employer's application process outside the CRM.
13. **Maintain each employer's status.** Applied → Shortlisted → Interview scheduled → Offered. Use permitted rejection/withdrawal/offer-declined transitions when appropriate.
14. **Confirm joining.** Obtain actual joining confirmation, enter the real date and save Joined. The CRM marks that course Placed, not merely Ready.
15. **Retain history.** The placed course's preparation actions become read only. Keep resume, interview feedback and application history available for authorised review.

### Who records each decision?

| Decision | Responsible user | What the next user receives |
| --- | --- | --- |
| Assign enquiry | Admin | Counsellor's assigned lead |
| Qualify and agree admission | Counsellor / authorised Admin | Won deal ready for enrolment |
| Record admission | Authorised Counsellor / Admin | Student account and course enrolment |
| Record verified payment | Authorised Admin / assigned Counsellor | Updated ledger and receipt |
| Record learning results | Assigned Trainer | Student feedback and confirmed training |
| Approve final teaching delivery | Admin | Completed batch teaching record |
| Submit resume profile | Student | Profile for Placement review |
| Record mock outcome | Authorised interviewer / staff | Actual result and feedback |
| Approve readiness | Placement / authorised Admin | Ready status and fee-clearance notification |
| Record company application/status | Placement / authorised Admin | Student application history and notifications |
| Confirm actual joining | Placement / authorised Admin | Linked course marked Placed |

## Further technical documentation

- [Admission rules](admission-workflow.md)
- [Batches and attendance](batches.md)
- [Individual trainer schedules](individual-trainer-schedules.md)
- [Course delivery](course-delivery.md)
- [Course transfers](course-transfers.md)
- [GST-inclusive fees](gst-inclusive-fees.md)
- [Placement preparation and fee clearance](placements.md)
- [Mock interviews](mock-interviews.md)
- [Jobs and applications](placement-jobs.md)
- [Gmail configuration](gmail-setup.md)
- [Supabase setup](supabase.md)
