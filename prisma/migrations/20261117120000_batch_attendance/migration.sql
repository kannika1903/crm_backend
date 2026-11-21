CREATE TABLE "batch_attendance" (
  "id" SERIAL PRIMARY KEY,
  "batch_id" INTEGER NOT NULL REFERENCES "batches"("id"),
  "enrolment_id" INTEGER NOT NULL REFERENCES "enrolments"("id"),
  "class_date" TEXT NOT NULL,
  "status" TEXT NOT NULL CHECK ("status" IN ('Present','Absent','Leave')),
  "marked_by" INTEGER NOT NULL REFERENCES "users"("id"),
  "updated_at" TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP::text,
  CONSTRAINT "batch_attendance_unique" UNIQUE ("batch_id","enrolment_id","class_date")
);
CREATE INDEX "batch_attendance_enrolment_id_idx" ON "batch_attendance"("enrolment_id");
