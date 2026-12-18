CREATE TABLE IF NOT EXISTS nx_office_delegations (
 assistant_id TEXT PRIMARY KEY REFERENCES users(id),
 owner_id TEXT NOT NULL REFERENCES users(id),
 code TEXT NOT NULL UNIQUE,
 CHECK (assistant_id<>owner_id)
);
