ALTER TABLE learning_messages ADD COLUMN student_notification_read_at TEXT;
UPDATE learning_messages SET student_notification_read_at=read_at WHERE read_at IS NOT NULL;
CREATE TABLE learning_message_replies (
  id TEXT PRIMARY KEY,
  message_id TEXT NOT NULL REFERENCES learning_messages(id) ON DELETE CASCADE,
  author_id INTEGER NOT NULL REFERENCES users(id),
  recipient_id INTEGER NOT NULL REFERENCES users(id),
  body TEXT NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 5000),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP::text,
  notification_read_at TEXT,
  CONSTRAINT reply_different_members CHECK (author_id<>recipient_id)
);
CREATE INDEX learning_message_replies_message_id_created_at_idx ON learning_message_replies(message_id,created_at);
CREATE INDEX learning_message_replies_recipient_id_notification_read_at_idx ON learning_message_replies(recipient_id,notification_read_at);
CREATE INDEX learning_message_student_notification_idx ON learning_messages(student_id,created_at) WHERE student_notification_read_at IS NULL;
