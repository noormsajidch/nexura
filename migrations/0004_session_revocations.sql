-- NEXURA Stage 15: revoked session token registry
CREATE TABLE IF NOT EXISTS nx_session_revocations (
  token_id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL CHECK (
    typeof(expires_at) = 'integer' AND expires_at > 0
  ),
  revoked_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE INDEX IF NOT EXISTS nx_session_revocations_expiry_idx
ON nx_session_revocations(expires_at);
