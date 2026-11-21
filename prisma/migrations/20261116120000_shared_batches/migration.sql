CREATE TABLE "batches" (
  "id" SERIAL PRIMARY KEY,
  "name" TEXT NOT NULL UNIQUE,
  "course_id" INTEGER NOT NULL REFERENCES "courses"("id"),
  "trainer_id" INTEGER NOT NULL REFERENCES "users"("id"),
  "start_date" TEXT NOT NULL,
  "class_days" TEXT NOT NULL,
  "start_time" TEXT NOT NULL,
  "end_time" TEXT NOT NULL,
  "capacity" INTEGER NOT NULL CHECK ("capacity" BETWEEN 1 AND 200),
  "status" TEXT NOT NULL DEFAULT 'Active' CHECK ("status" IN ('Active', 'Completed')),
  "created_at" TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP::text,
  CONSTRAINT "batch_time_range" CHECK (
    "start_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND
    "end_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND "start_time" < "end_time"
  )
);
CREATE INDEX "batches_trainer_id_idx" ON "batches"("trainer_id");
ALTER TABLE "enrolments" ADD COLUMN "batch_id" INTEGER REFERENCES "batches"("id");
CREATE INDEX "enrolments_batch_id_idx" ON "enrolments"("batch_id");
CREATE UNIQUE INDEX "enrolments_student_id_batch_id_key" ON "enrolments"("student_id", "batch_id");
