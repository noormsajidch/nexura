-- Preserve all existing account records while extending the allowed collections.
CREATE TABLE nx_account_records_v3 (
 owner_id TEXT NOT NULL REFERENCES users(id),
 collection TEXT NOT NULL CHECK(collection IN ('staff','customers','policies','criteria','targets','cashbooks','transactions','files','movements','renewals','events','attachments','performanceEntries','dispatches','customLists','customRows','taskOccurrences','workflowLinks')),
 record_id TEXT NOT NULL,
 data_json TEXT NOT NULL CHECK(json_valid(data_json)),
 revision INTEGER NOT NULL CHECK(revision>=1),
 PRIMARY KEY(owner_id,collection,record_id)
);
INSERT INTO nx_account_records_v3(owner_id,collection,record_id,data_json,revision)
 SELECT owner_id,collection,record_id,data_json,revision FROM nx_account_records;
DROP TABLE nx_account_records;
ALTER TABLE nx_account_records_v3 RENAME TO nx_account_records;
