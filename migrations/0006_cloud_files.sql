CREATE TABLE IF NOT EXISTS nx_cloud_files (
 owner_id TEXT NOT NULL REFERENCES users(id),
 file_id TEXT NOT NULL,
 name TEXT NOT NULL,
 mime TEXT NOT NULL,
 size INTEGER NOT NULL CHECK(size BETWEEN 1 AND 20971520),
 digest TEXT NOT NULL,
 complete INTEGER NOT NULL DEFAULT 0 CHECK(complete IN (0,1)),
 PRIMARY KEY(owner_id,file_id)
);
CREATE TABLE IF NOT EXISTS nx_cloud_file_parts (
 owner_id TEXT NOT NULL,
 file_id TEXT NOT NULL,
 part INTEGER NOT NULL CHECK(part BETWEEN 0 AND 79),
 bytes BLOB NOT NULL CHECK(length(bytes) BETWEEN 1 AND 262144),
 PRIMARY KEY(owner_id,file_id,part),
 FOREIGN KEY(owner_id,file_id) REFERENCES nx_cloud_files(owner_id,file_id)
);
