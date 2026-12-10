CREATE TABLE IF NOT EXISTS nx_account_access (
 user_id TEXT PRIMARY KEY REFERENCES users(id),
 blocked INTEGER NOT NULL DEFAULT 0 CHECK(blocked IN (0,1)),
 archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1)),
 block_at INTEGER,
 office_role TEXT CHECK(office_role IN ('assistant','representative')),
 updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS nx_office_assignments (
 id TEXT PRIMARY KEY,
 owner_id TEXT NOT NULL REFERENCES users(id),
 assignee_id TEXT NOT NULL REFERENCES users(id),
 kind TEXT NOT NULL CHECK(kind IN ('dispatch','task','policy')),
 title TEXT NOT NULL,
 instructions TEXT NOT NULL,
 due_date TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'Assigned' CHECK(status IN ('Assigned','In progress','Submitted','Closed')),
 response TEXT NOT NULL DEFAULT '',
 revision INTEGER NOT NULL DEFAULT 1,
 created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS nx_assignment_inbox ON nx_office_assignments (assignee_id,created_at);
