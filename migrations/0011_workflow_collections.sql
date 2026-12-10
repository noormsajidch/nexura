CREATE TABLE IF NOT EXISTS nx_workflow_records (
 owner_id TEXT NOT NULL REFERENCES users(id),
 collection TEXT NOT NULL CHECK(collection IN ('taskOccurrences','workflowLinks')),
 record_id TEXT NOT NULL,
 data_json TEXT NOT NULL CHECK(json_valid(data_json)),
 revision INTEGER NOT NULL CHECK(revision>=1),
 PRIMARY KEY(owner_id,collection,record_id)
);
