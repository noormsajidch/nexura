
CREATE TABLE IF NOT EXISTS nx_workspaces (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS nx_workspace_members (
  workspace_id TEXT NOT NULL
    REFERENCES nx_workspaces(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  role TEXT NOT NULL CHECK(role IN (
    'owner','admin','manager','staff','viewer'
  )),
  PRIMARY KEY(workspace_id,user_id)
);

CREATE INDEX IF NOT EXISTS nx_members_user_idx
ON nx_workspace_members(user_id);

CREATE TABLE IF NOT EXISTS nx_workspace_records (
  workspace_id TEXT NOT NULL
    REFERENCES nx_workspaces(id),

  collection TEXT NOT NULL CHECK(collection IN (
    'staff','customers','policies','criteria',
    'targets','cashbooks','transactions','files',
    'movements','renewals','events','attachments',
    'performanceEntries'
  )),

  record_id TEXT NOT NULL,

  data_json TEXT NOT NULL CHECK(
    CASE WHEN json_valid(data_json) THEN COALESCE(
      json_type(data_json)='object' AND
      json_type(data_json,'$.id')='text' AND
      json_extract(data_json,'$.id')=record_id, 0
    ) ELSE 0 END
  ),

  revision INTEGER NOT NULL DEFAULT 1
    CHECK(typeof(revision)='integer' AND revision>=1),

  updated_by TEXT NOT NULL REFERENCES users(id),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

  PRIMARY KEY(workspace_id,collection,record_id)
);
