CREATE TABLE learning_messages (
  id TEXT PRIMARY KEY,
  enrolment_id INTEGER NOT NULL REFERENCES enrolments(id),
  sender_id INTEGER NOT NULL REFERENCES users(id),
  student_id INTEGER NOT NULL REFERENCES users(id),
  subject TEXT NOT NULL CHECK (length(trim(subject)) BETWEEN 1 AND 150),
  body TEXT NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 5000),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP::text,
  read_at TEXT
);
CREATE INDEX learning_messages_student_id_created_at_idx ON learning_messages(student_id, created_at);
CREATE INDEX learning_messages_sender_id_created_at_idx ON learning_messages(sender_id, created_at);
