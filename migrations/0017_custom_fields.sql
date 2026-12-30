-- Additive schema: do not rebuild or modify existing business record tables.
CREATE TABLE IF NOT EXISTS nx_custom_field_defs (
 owner_id TEXT NOT NULL REFERENCES users(id),
 collection TEXT NOT NULL CHECK(collection='customFieldDefs'),
 record_id TEXT NOT NULL,
 data_json TEXT NOT NULL CHECK(json_valid(data_json)),
 revision INTEGER NOT NULL CHECK(revision>=1),
 PRIMARY KEY(owner_id,collection,record_id)
);
CREATE TRIGGER IF NOT EXISTS nx_version_custom_defs_insert AFTER INSERT ON nx_custom_field_defs BEGIN
 INSERT INTO nx_sync_versions(owner_id,version) VALUES(NEW.owner_id,1) ON CONFLICT(owner_id) DO UPDATE SET version=version+1;
END;
CREATE TRIGGER IF NOT EXISTS nx_version_custom_defs_update AFTER UPDATE ON nx_custom_field_defs BEGIN
 INSERT INTO nx_sync_versions(owner_id,version) VALUES(NEW.owner_id,1) ON CONFLICT(owner_id) DO UPDATE SET version=version+1;
END;
