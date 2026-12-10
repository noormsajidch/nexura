CREATE TABLE IF NOT EXISTS nx_feedback_links (owner_id TEXT PRIMARY KEY REFERENCES users(id), slug TEXT NOT NULL UNIQUE);
ALTER TABLE nx_guest_inbox ADD COLUMN owner_id TEXT REFERENCES users(id);
CREATE INDEX IF NOT EXISTS nx_guest_owner_idx ON nx_guest_inbox(owner_id,created_at);
