BEGIN;
CREATE TABLE delivery_plans (
 batch_id INTEGER PRIMARY KEY REFERENCES batches(id), planned_weeks INTEGER NOT NULL CHECK(planned_weeks BETWEEN 1 AND 52),
 planned_start TEXT NOT NULL, planned_end TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'In progress'
 CHECK(status IN ('In progress','Awaiting approval','Changes requested','Completed')),
 revision INTEGER NOT NULL DEFAULT 1, created_by INTEGER NOT NULL, completion_date TEXT,
 request_notes TEXT NOT NULL DEFAULT '', requested_by INTEGER, requested_name TEXT NOT NULL DEFAULT '', requested_at TEXT,
 review_notes TEXT NOT NULL DEFAULT '', reviewed_by INTEGER, reviewed_name TEXT NOT NULL DEFAULT '', reviewed_at TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP::text
);
CREATE TABLE delivery_topics (
 id SERIAL PRIMARY KEY, batch_id INTEGER NOT NULL REFERENCES delivery_plans(batch_id) ON DELETE CASCADE,
 week_number INTEGER NOT NULL CHECK(week_number BETWEEN 1 AND 52), title TEXT NOT NULL,
 UNIQUE(batch_id,week_number,title)
);
CREATE TABLE delivery_reports (
 id SERIAL PRIMARY KEY, batch_id INTEGER NOT NULL REFERENCES delivery_plans(batch_id) ON DELETE CASCADE,
 week_number INTEGER NOT NULL CHECK(week_number BETWEEN 1 AND 52), classes_count INTEGER NOT NULL CHECK(classes_count BETWEEN 0 AND 100),
 notes TEXT NOT NULL, trainer_id INTEGER NOT NULL, trainer_name TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 1, submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP::text,
 UNIQUE(batch_id,week_number)
);
CREATE TABLE delivery_report_topics (
 topic_id INTEGER PRIMARY KEY REFERENCES delivery_topics(id) ON DELETE CASCADE,
 report_id INTEGER NOT NULL REFERENCES delivery_reports(id) ON DELETE CASCADE
);
CREATE INDEX delivery_report_topics_report_id_idx ON delivery_report_topics(report_id);
ALTER TABLE delivery_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE delivery_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE delivery_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE delivery_report_topics ENABLE ROW LEVEL SECURITY;
COMMIT;
