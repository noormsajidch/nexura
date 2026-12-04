CREATE TABLE IF NOT EXISTS nx_business_reset (
 owner_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id),
 generation INTEGER NOT NULL DEFAULT 0 CHECK(generation>=0),
 challenge TEXT,
 session_id TEXT,
 ready_at INTEGER,
 expires_at INTEGER,
 execution_id TEXT
);
