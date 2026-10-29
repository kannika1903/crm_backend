ALTER TABLE learning_messages
  ADD COLUMN message_type TEXT NOT NULL DEFAULT 'Notes',
  ADD COLUMN leave_from TEXT,
  ADD COLUMN leave_to TEXT,
  ADD CONSTRAINT learning_message_type_check CHECK (message_type IN ('Notes','Announcement','Leave notice')),
  ADD CONSTRAINT learning_message_leave_check CHECK (
    (message_type='Leave notice' AND leave_from IS NOT NULL AND leave_to IS NOT NULL AND leave_from<=leave_to)
    OR (message_type<>'Leave notice' AND leave_from IS NULL AND leave_to IS NULL)
  );
CREATE TABLE learning_message_files (
  id TEXT PRIMARY KEY,
  message_id TEXT NOT NULL REFERENCES learning_messages(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  size INTEGER NOT NULL CHECK (size>0 AND size<=10485760),
  content BYTEA NOT NULL,
  CONSTRAINT learning_message_file_size_check CHECK (octet_length(content)=size)
);
CREATE INDEX learning_message_files_message_id_idx ON learning_message_files(message_id);
