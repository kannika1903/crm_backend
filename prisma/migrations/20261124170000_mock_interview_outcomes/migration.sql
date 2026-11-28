ALTER TABLE placement_mock_interviews
 ADD COLUMN status TEXT NOT NULL DEFAULT 'Scheduled' CHECK(status IN ('Scheduled','Completed','No-show','Cancelled')),
 ADD COLUMN result TEXT CHECK(result IN ('Passed','Needs practice')),
 ADD COLUMN feedback TEXT NOT NULL DEFAULT '',
 ADD COLUMN completed_at TIMESTAMPTZ,
 ADD COLUMN updated_by INTEGER REFERENCES users(id),
 ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
 ADD CONSTRAINT mock_interview_outcome_check CHECK ((status='Completed' AND result IS NOT NULL AND completed_at IS NOT NULL) OR (status<>'Completed' AND result IS NULL AND completed_at IS NULL));
