-- DropForeignKey
ALTER TABLE "learning_messages" DROP CONSTRAINT "learning_messages_enrolment_id_fkey";

-- DropForeignKey
ALTER TABLE "learning_messages" DROP CONSTRAINT "learning_messages_sender_id_fkey";

-- DropForeignKey
ALTER TABLE "learning_messages" DROP CONSTRAINT "learning_messages_student_id_fkey";

-- AlterTable
ALTER TABLE "audit" ALTER COLUMN "created_at" SET DEFAULT CURRENT_TIMESTAMP::text;

-- AlterTable
ALTER TABLE "crm_accounts" ALTER COLUMN "created_at" SET DEFAULT CURRENT_TIMESTAMP::text;

-- AlterTable
ALTER TABLE "crm_activities" ALTER COLUMN "created_at" SET DEFAULT CURRENT_TIMESTAMP::text;

-- AlterTable
ALTER TABLE "crm_contacts" ALTER COLUMN "created_at" SET DEFAULT CURRENT_TIMESTAMP::text;

-- AlterTable
ALTER TABLE "crm_conversions" ALTER COLUMN "created_at" SET DEFAULT CURRENT_TIMESTAMP::text;

-- AlterTable
ALTER TABLE "crm_deals" ALTER COLUMN "created_at" SET DEFAULT CURRENT_TIMESTAMP::text,
ALTER COLUMN "updated_at" SET DEFAULT CURRENT_TIMESTAMP::text;

-- AlterTable
ALTER TABLE "crm_notes" ALTER COLUMN "created_at" SET DEFAULT CURRENT_TIMESTAMP::text;

-- AlterTable
ALTER TABLE "enrolments" ALTER COLUMN "created_at" SET DEFAULT CURRENT_TIMESTAMP::text;

-- AlterTable
ALTER TABLE "learning_events" ALTER COLUMN "created_at" SET DEFAULT CURRENT_TIMESTAMP::text;

-- AlterTable
ALTER TABLE "learning_messages" ALTER COLUMN "created_at" SET DEFAULT CURRENT_TIMESTAMP::text;

-- AlterTable
ALTER TABLE "learning_submissions" ALTER COLUMN "submitted_at" SET DEFAULT CURRENT_TIMESTAMP::text;

-- AlterTable
ALTER TABLE "learning_tasks" ALTER COLUMN "created_at" SET DEFAULT CURRENT_TIMESTAMP::text,
ALTER COLUMN "updated_at" SET DEFAULT CURRENT_TIMESTAMP::text;

-- AlterTable
ALTER TABLE "notes" ALTER COLUMN "created_at" SET DEFAULT CURRENT_TIMESTAMP::text;

-- AlterTable
ALTER TABLE "payments" ALTER COLUMN "created_at" SET DEFAULT CURRENT_TIMESTAMP::text;

-- AlterTable
ALTER TABLE "website_submissions" ALTER COLUMN "created_at" SET DEFAULT CURRENT_TIMESTAMP::text;

-- AddForeignKey
ALTER TABLE "learning_messages" ADD CONSTRAINT "learning_messages_enrolment_id_fkey" FOREIGN KEY ("enrolment_id") REFERENCES "enrolments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_messages" ADD CONSTRAINT "learning_messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_messages" ADD CONSTRAINT "learning_messages_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
