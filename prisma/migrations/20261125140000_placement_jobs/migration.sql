CREATE TABLE placement_jobs (
 id SERIAL PRIMARY KEY, company TEXT NOT NULL, title TEXT NOT NULL, skills TEXT NOT NULL,
 location TEXT NOT NULL, work_mode TEXT NOT NULL CHECK(work_mode IN ('Onsite','Hybrid','Remote')),
 deadline TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'Open' CHECK(status IN ('Open','Closed')),
 revision INTEGER NOT NULL DEFAULT 1, created_by INTEGER NOT NULL REFERENCES users(id),
 created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE placement_applications (
 id SERIAL PRIMARY KEY, job_id INTEGER NOT NULL REFERENCES placement_jobs(id),
 enrolment_id INTEGER NOT NULL REFERENCES enrolments(id), student_id INTEGER NOT NULL REFERENCES users(id),
 status TEXT NOT NULL DEFAULT 'Applied' CHECK(status IN ('Applied','Shortlisted','Interview scheduled','Offered','Joined','Rejected','Withdrawn','Offer declined')),
 consent_by INTEGER NOT NULL REFERENCES users(id), consent_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
 consent_notes TEXT NOT NULL, notes TEXT NOT NULL, joined_on TEXT,
 revision INTEGER NOT NULL DEFAULT 1, created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(job_id,student_id), CHECK((status='Joined' AND joined_on IS NOT NULL) OR (status<>'Joined' AND joined_on IS NULL))
);
CREATE TABLE placement_application_events (
 id SERIAL PRIMARY KEY, application_id INTEGER NOT NULL REFERENCES placement_applications(id),
 status TEXT NOT NULL, notes TEXT NOT NULL, actor_id INTEGER NOT NULL REFERENCES users(id),
 created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX placement_applications_student_id_idx ON placement_applications(student_id);
CREATE INDEX placement_application_events_application_id_idx ON placement_application_events(application_id);
ALTER TABLE placement_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE placement_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE placement_application_events ENABLE ROW LEVEL SECURITY;
