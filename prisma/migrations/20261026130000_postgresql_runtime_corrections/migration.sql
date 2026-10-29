-- Preserve SQLite's case-insensitive uniqueness for business identifiers.
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_key ON users (lower(email));
CREATE UNIQUE INDEX IF NOT EXISTS leads_email_lower_key ON leads (lower(email));
CREATE UNIQUE INDEX IF NOT EXISTS crm_contacts_email_lower_key ON crm_contacts (lower(email));
CREATE UNIQUE INDEX IF NOT EXISTS crm_accounts_name_lower_key ON crm_accounts (lower(name));

-- SQLite-era defaults stored the literal text "CURRENT_TIMESTAMP" in several
-- tables. New PostgreSQL rows must get an actual timestamp rendered as text.
ALTER TABLE notes ALTER COLUMN created_at SET DEFAULT CURRENT_TIMESTAMP::text;
ALTER TABLE enrolments ALTER COLUMN created_at SET DEFAULT CURRENT_TIMESTAMP::text;
ALTER TABLE payments ALTER COLUMN created_at SET DEFAULT CURRENT_TIMESTAMP::text;
ALTER TABLE audit ALTER COLUMN created_at SET DEFAULT CURRENT_TIMESTAMP::text;
ALTER TABLE crm_accounts ALTER COLUMN created_at SET DEFAULT CURRENT_TIMESTAMP::text;
ALTER TABLE crm_contacts ALTER COLUMN created_at SET DEFAULT CURRENT_TIMESTAMP::text;
ALTER TABLE crm_deals ALTER COLUMN created_at SET DEFAULT CURRENT_TIMESTAMP::text;
ALTER TABLE crm_deals ALTER COLUMN updated_at SET DEFAULT CURRENT_TIMESTAMP::text;
ALTER TABLE crm_conversions ALTER COLUMN created_at SET DEFAULT CURRENT_TIMESTAMP::text;
ALTER TABLE crm_activities ALTER COLUMN created_at SET DEFAULT CURRENT_TIMESTAMP::text;
ALTER TABLE crm_notes ALTER COLUMN created_at SET DEFAULT CURRENT_TIMESTAMP::text;
ALTER TABLE website_submissions ALTER COLUMN created_at SET DEFAULT CURRENT_TIMESTAMP::text;
ALTER TABLE learning_tasks ALTER COLUMN created_at SET DEFAULT CURRENT_TIMESTAMP::text;
ALTER TABLE learning_tasks ALTER COLUMN updated_at SET DEFAULT CURRENT_TIMESTAMP::text;
ALTER TABLE learning_submissions ALTER COLUMN submitted_at SET DEFAULT CURRENT_TIMESTAMP::text;
ALTER TABLE learning_events ALTER COLUMN created_at SET DEFAULT CURRENT_TIMESTAMP::text;

ALTER TABLE users ADD CONSTRAINT users_role_check
  CHECK (role IN ('admin', 'counsellor', 'student')) NOT VALID;
ALTER TABLE users ADD CONSTRAINT users_active_check CHECK (active IN (0, 1)) NOT VALID;
ALTER TABLE courses ADD CONSTRAINT courses_fee_check CHECK (fee > 0) NOT VALID;
ALTER TABLE leads ADD CONSTRAINT leads_mode_check CHECK (mode IN ('Online', 'Classroom')) NOT VALID;
ALTER TABLE leads ADD CONSTRAINT leads_status_check CHECK (status IN (
  'Not contacted', 'RNR/Not Reachable', 'In progress', 'Call me later',
  'Bad timing', 'Junk lead', 'Network coverage', 'Converted', 'Not interested',
  'Language barrier', 'New', 'Contacted', 'Demo scheduled', 'Interested',
  'Enrolled', 'Lost'
)) NOT VALID;
ALTER TABLE leads ADD CONSTRAINT leads_employee_count_check
  CHECK (employee_count IS NULL OR employee_count >= 0) NOT VALID;
ALTER TABLE leads ADD CONSTRAINT leads_annual_revenue_check
  CHECK (annual_revenue IS NULL OR annual_revenue >= 0) NOT VALID;
ALTER TABLE enrolments ADD CONSTRAINT enrolments_total_fee_check CHECK (total_fee > 0) NOT VALID;
ALTER TABLE enrolments ADD CONSTRAINT enrolments_progress_check CHECK (progress BETWEEN 0 AND 100) NOT VALID;
ALTER TABLE enrolments ADD CONSTRAINT enrolments_placement_check
  CHECK (placement IN ('Training', 'Interview ready', 'Interviewing', 'Placed')) NOT VALID;
ALTER TABLE payments ADD CONSTRAINT payments_amount_check CHECK (amount > 0) NOT VALID;
ALTER TABLE crm_deals ADD CONSTRAINT crm_deals_amount_check CHECK (amount >= 0) NOT VALID;
ALTER TABLE crm_deals ADD CONSTRAINT crm_deals_stage_check CHECK (stage IN (
  'Qualification', 'Needs analysis', 'Proposal', 'Negotiation', 'Closed won', 'Closed lost'
)) NOT VALID;
ALTER TABLE crm_activities ADD CONSTRAINT crm_activities_type_check CHECK (type IN ('task', 'meeting', 'call')) NOT VALID;
ALTER TABLE crm_activities ADD CONSTRAINT crm_activities_entity_check
  CHECK (entity IN ('lead', 'contact', 'account', 'deal')) NOT VALID;
ALTER TABLE crm_activities ADD CONSTRAINT crm_activities_status_check
  CHECK (status IN ('Open', 'Completed', 'Cancelled')) NOT VALID;
ALTER TABLE crm_activities ADD CONSTRAINT crm_activities_priority_check
  CHECK (priority IN ('Low', 'Normal', 'High')) NOT VALID;
ALTER TABLE website_submissions ADD CONSTRAINT website_submissions_duplicate_check
  CHECK (duplicate IN (0, 1)) NOT VALID;
ALTER TABLE website_assignment ADD CONSTRAINT website_assignment_id_check CHECK (id = 1) NOT VALID;
ALTER TABLE learning_tasks ADD CONSTRAINT learning_tasks_priority_check
  CHECK (priority IN ('Normal', 'High', 'Low')) NOT VALID;
ALTER TABLE learning_tasks ADD CONSTRAINT learning_tasks_status_check CHECK (status IN (
  'Assigned', 'In progress', 'Submitted', 'Changes requested', 'Completed', 'Cancelled'
)) NOT VALID;
ALTER TABLE learning_submissions ADD CONSTRAINT learning_submissions_status_check
  CHECK (review_status IN ('Pending', 'Approved', 'Changes requested')) NOT VALID;
ALTER TABLE learning_submissions ADD CONSTRAINT learning_submissions_score_check
  CHECK (score IS NULL OR score BETWEEN 0 AND 100) NOT VALID;

DO $$
DECLARE constraint_name text;
BEGIN
  FOREACH constraint_name IN ARRAY ARRAY[
    'users_role_check', 'users_active_check', 'courses_fee_check', 'leads_mode_check',
    'leads_status_check', 'leads_employee_count_check', 'leads_annual_revenue_check',
    'enrolments_total_fee_check', 'enrolments_progress_check', 'enrolments_placement_check',
    'payments_amount_check', 'crm_deals_amount_check', 'crm_deals_stage_check',
    'crm_activities_type_check', 'crm_activities_entity_check', 'crm_activities_status_check',
    'crm_activities_priority_check', 'website_submissions_duplicate_check',
    'website_assignment_id_check', 'learning_tasks_priority_check', 'learning_tasks_status_check',
    'learning_submissions_status_check', 'learning_submissions_score_check'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I VALIDATE CONSTRAINT %I',
      CASE
        WHEN constraint_name LIKE 'users_%' THEN 'users'
        WHEN constraint_name LIKE 'courses_%' THEN 'courses'
        WHEN constraint_name LIKE 'leads_%' THEN 'leads'
        WHEN constraint_name LIKE 'enrolments_%' THEN 'enrolments'
        WHEN constraint_name LIKE 'payments_%' THEN 'payments'
        WHEN constraint_name LIKE 'crm_deals_%' THEN 'crm_deals'
        WHEN constraint_name LIKE 'crm_activities_%' THEN 'crm_activities'
        WHEN constraint_name LIKE 'website_submissions_%' THEN 'website_submissions'
        WHEN constraint_name LIKE 'website_assignment_%' THEN 'website_assignment'
        WHEN constraint_name LIKE 'learning_tasks_%' THEN 'learning_tasks'
        ELSE 'learning_submissions'
      END,
      constraint_name);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION prevent_crm_history_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% records cannot be changed or deleted', TG_TABLE_NAME;
END $$;

CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit
  FOR EACH ROW EXECUTE FUNCTION prevent_crm_history_mutation();
CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit
  FOR EACH ROW EXECUTE FUNCTION prevent_crm_history_mutation();
CREATE TRIGGER learning_events_no_update BEFORE UPDATE ON learning_events
  FOR EACH ROW EXECUTE FUNCTION prevent_crm_history_mutation();
CREATE TRIGGER learning_events_no_delete BEFORE DELETE ON learning_events
  FOR EACH ROW EXECUTE FUNCTION prevent_crm_history_mutation();
