BEGIN;
ALTER TABLE enrolments ADD COLUMN class_days TEXT NOT NULL DEFAULT '';
ALTER TABLE enrolments ADD COLUMN start_time TEXT NOT NULL DEFAULT '';
ALTER TABLE enrolments ADD COLUMN end_time TEXT NOT NULL DEFAULT '';
ALTER TABLE enrolments ADD CONSTRAINT enrolments_individual_schedule_check CHECK (
  (class_days='' AND start_time='' AND end_time='') OR
  (batch_id IS NULL AND class_days<>'' AND
   start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND
   end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND start_time<end_time)
);
CREATE INDEX enrolments_individual_trainer_schedule_idx ON enrolments(trainer_id)
WHERE batch_id IS NULL AND enrolment_status='Active' AND start_time<>'';
COMMIT;
