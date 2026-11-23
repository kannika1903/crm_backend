CREATE TABLE IF NOT EXISTS recorded_demo_shares (
 id SERIAL PRIMARY KEY,
 lead_id INTEGER NOT NULL REFERENCES leads(id),
 created_by INTEGER NOT NULL REFERENCES users(id),
 recipient_email TEXT NOT NULL,
 recording_title TEXT NOT NULL,
 recording_url TEXT NOT NULL,
 personal_message TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'Prepared' CHECK(status IN ('Prepared','Sent')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP::text,
 sent_at TEXT,
 sent_by INTEGER REFERENCES users(id)
);
ALTER TABLE recorded_demo_shares ADD COLUMN IF NOT EXISTS request_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS recorded_demo_shares_request_key_key ON recorded_demo_shares(request_key);
CREATE INDEX IF NOT EXISTS recorded_demo_shares_lead_id_idx ON recorded_demo_shares(lead_id);
CREATE TABLE recorded_demo_deliveries (
 share_id INTEGER PRIMARY KEY REFERENCES recorded_demo_shares(id),
 status TEXT NOT NULL CHECK(status IN ('Sending','Sent','Failed','Unconfirmed')),
 provider_id TEXT,
 error_message TEXT NOT NULL DEFAULT '',
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP::text
);
ALTER TABLE recorded_demo_shares ENABLE ROW LEVEL SECURITY;
ALTER TABLE recorded_demo_deliveries ENABLE ROW LEVEL SECURITY;
