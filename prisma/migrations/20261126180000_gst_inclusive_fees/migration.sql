-- Course catalogue prices are totals, inclusive of the configured GST rate.
BEGIN;
ALTER TABLE courses ADD COLUMN gst_rate INTEGER NOT NULL DEFAULT 18;
ALTER TABLE courses ADD CONSTRAINT courses_gst_rate_check CHECK (gst_rate IN (0,18));
-- Preserve historical enrolment receipts until explicitly reconciled by the business.
ALTER TABLE enrolments ADD COLUMN gst_rate INTEGER NOT NULL DEFAULT 0;
ALTER TABLE enrolments ALTER COLUMN gst_rate SET DEFAULT 18;
ALTER TABLE enrolments ADD CONSTRAINT enrolments_gst_rate_check CHECK (gst_rate IN (0,18));
COMMIT;
