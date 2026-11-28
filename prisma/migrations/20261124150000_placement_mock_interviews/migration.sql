CREATE TABLE placement_mock_interviews (
 id SERIAL PRIMARY KEY,
 enrolment_id INTEGER NOT NULL REFERENCES enrolments(id),
 interviewer_id INTEGER NOT NULL REFERENCES users(id),
 created_by INTEGER NOT NULL REFERENCES users(id),
 request_key TEXT NOT NULL UNIQUE,
 starts_at TIMESTAMPTZ NOT NULL,
 ends_at TIMESTAMPTZ NOT NULL,
 meeting_url TEXT NOT NULL,
 instructions TEXT NOT NULL,
 email_status TEXT NOT NULL DEFAULT 'Sending' CHECK(email_status IN ('Sending','Sent','Failed','Unconfirmed')),
 email_error TEXT NOT NULL DEFAULT '',
 provider_id TEXT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(ends_at > starts_at)
);
CREATE INDEX placement_mock_interviews_interviewer_id_starts_at_idx ON placement_mock_interviews(interviewer_id,starts_at);
CREATE INDEX placement_mock_interviews_enrolment_id_starts_at_idx ON placement_mock_interviews(enrolment_id,starts_at);
ALTER TABLE placement_mock_interviews ENABLE ROW LEVEL SECURITY;
