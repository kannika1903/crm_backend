ALTER TABLE "enrolments" ADD COLUMN "enrolment_status" TEXT NOT NULL DEFAULT 'Active'
  CHECK ("enrolment_status" IN ('Active','Transferred'));
CREATE TABLE "course_transfers" (
  "id" SERIAL PRIMARY KEY,
  "source_enrolment_id" INTEGER NOT NULL UNIQUE REFERENCES "enrolments"("id"),
  "target_enrolment_id" INTEGER NOT NULL UNIQUE REFERENCES "enrolments"("id"),
  "credit" INTEGER NOT NULL CHECK ("credit" BETWEEN 0 AND 100000000),
  "reason" TEXT NOT NULL,
  "approved_by" INTEGER NOT NULL REFERENCES "users"("id"),
  "created_at" TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP::text,
  CHECK ("source_enrolment_id" <> "target_enrolment_id")
);
ALTER TABLE "course_transfers" ENABLE ROW LEVEL SECURITY;
