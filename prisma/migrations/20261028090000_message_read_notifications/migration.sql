ALTER TABLE learning_messages ADD COLUMN receipt_seen_at TEXT;
ALTER TABLE learning_messages ADD CONSTRAINT learning_message_receipt_check
  CHECK (receipt_seen_at IS NULL OR read_at IS NOT NULL);
CREATE INDEX learning_message_unread_idx ON learning_messages(student_id,created_at)
  WHERE read_at IS NULL;
CREATE INDEX learning_message_receipt_idx ON learning_messages(sender_id,read_at)
  WHERE read_at IS NOT NULL AND receipt_seen_at IS NULL;
