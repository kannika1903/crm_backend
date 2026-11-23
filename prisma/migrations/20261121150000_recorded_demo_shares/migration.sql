CREATE TABLE recorded_demo_shares (
  id SERIAL PRIMARY KEY,
  lead_id INTEGER NOT NULL REFERENCES leads(id),
  created_by INTEGER NOT NULL REFERENCES users(id),
  recipient_email TEXT NOT NULL,
  recording_title TEXT NOT NULL,
  recording_url TEXT NOT NULL,
  personal_message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Prepared' CHECK (status IN ('Prepared', 'Sent')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP::text,
  sent_at TEXT,
  sent_by INTEGER REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX recorded_demo_shares_lead_created_idx ON recorded_demo_shares(lead_id, created_at DESC, id DESC);
ALTER TABLE recorded_demo_shares ENABLE ROW LEVEL SECURITY;
