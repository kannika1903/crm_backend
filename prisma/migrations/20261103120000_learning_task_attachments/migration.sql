CREATE TABLE "learning_task_files" (
    "id" SERIAL NOT NULL,
    "task_id" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "size" INTEGER NOT NULL CHECK ("size" > 0 AND "size" <= 10485760),
    "content" BYTEA NOT NULL,
    CONSTRAINT "learning_task_files_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "learning_task_files_content_size_check" CHECK (octet_length("content") = "size"),
    CONSTRAINT "learning_task_files_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "learning_tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "learning_task_files_task_id_idx" ON "learning_task_files"("task_id");
