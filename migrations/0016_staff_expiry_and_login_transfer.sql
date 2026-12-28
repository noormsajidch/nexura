CREATE TABLE IF NOT EXISTS nx_staff_expiry_state(owner_id TEXT PRIMARY KEY,dirty INTEGER NOT NULL DEFAULT 1);

CREATE INDEX IF NOT EXISTS nx_expiry_task_staff ON tasks(owner_id,json_extract(task_data,'$.staff'));

CREATE VIEW IF NOT EXISTS nx_staff_expiry_current AS
  SELECT owner_id,record_id AS staff_id,json_extract(data_json,'$.expiryDate') AS due,
   date(json_extract(data_json,'$.expiryDate'),'-7 days')||'T09:00' AS reminder,
   'staff-expiry:'||record_id||':'||json_extract(data_json,'$.expiryDate') AS auto_key,
   substr('Renew staff registration / code · '||COALESCE(json_extract(data_json,'$.name'),record_id)||
    CASE WHEN COALESCE(json_extract(data_json,'$.code'),'')<>'' THEN ' ('||json_extract(data_json,'$.code')||')' ELSE '' END,1,200) AS title
  FROM nx_account_records WHERE collection='staff' AND COALESCE(json_extract(data_json,'$.deletedAt'),'')=''
   AND COALESCE(json_extract(data_json,'$.archivedAt'),'')=''
   AND json_extract(data_json,'$.expiryDate') GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
   AND date(json_extract(data_json,'$.expiryDate'),'+0 days')=json_extract(data_json,'$.expiryDate');

CREATE VIEW IF NOT EXISTS nx_staff_expiry_winners AS SELECT s.*,(
  SELECT t.id FROM tasks t WHERE t.owner_id=s.owner_id AND json_extract(t.task_data,'$.staff')=s.staff_id
   AND json_extract(t.task_data,'$.due')=s.due AND (json_extract(t.task_data,'$.autoKey') IN (
 'staff-expiry-'||json_extract(t.task_data,'$.staff')||'-warning',
 'staff-expiry-'||json_extract(t.task_data,'$.staff')||'-due',
 'staff-expiry:'||json_extract(t.task_data,'$.staff')||':'||json_extract(t.task_data,'$.due')
 ))
   AND COALESCE(json_extract(t.task_data,'$.expirySuperseded'),0)=0
   ORDER BY CASE WHEN t.status IN ('Completed','completed') THEN 0 ELSE 1 END,
    CASE WHEN json_extract(t.task_data,'$.autoKey')=s.auto_key THEN 0 ELSE 1 END,
    CASE WHEN json_extract(t.task_data,'$.autoKey')='staff-expiry-'||s.staff_id||'-warning' THEN 0 ELSE 1 END,t.id LIMIT 1
  ) AS winner_id FROM nx_staff_expiry_current s;

CREATE TRIGGER IF NOT EXISTS nx_expiry_staff_insert AFTER INSERT ON nx_account_records
  WHEN NEW.collection='staff'
  BEGIN INSERT INTO nx_staff_expiry_state(owner_id,dirty) VALUES(NEW.owner_id,1) ON CONFLICT(owner_id) DO UPDATE SET dirty=1; END;

CREATE TRIGGER IF NOT EXISTS nx_expiry_staff_update AFTER UPDATE ON nx_account_records
  WHEN NEW.collection='staff' AND (json_extract(OLD.data_json,'$.expiryDate') IS NOT json_extract(NEW.data_json,'$.expiryDate') OR json_extract(OLD.data_json,'$.archivedAt') IS NOT json_extract(NEW.data_json,'$.archivedAt') OR json_extract(OLD.data_json,'$.deletedAt') IS NOT json_extract(NEW.data_json,'$.deletedAt') OR json_extract(OLD.data_json,'$.name') IS NOT json_extract(NEW.data_json,'$.name') OR json_extract(OLD.data_json,'$.code') IS NOT json_extract(NEW.data_json,'$.code'))
  BEGIN INSERT INTO nx_staff_expiry_state(owner_id,dirty) VALUES(NEW.owner_id,1) ON CONFLICT(owner_id) DO UPDATE SET dirty=1; END;

CREATE TRIGGER IF NOT EXISTS nx_expiry_staff_delete AFTER DELETE ON nx_account_records
  WHEN OLD.collection='staff'
  BEGIN INSERT INTO nx_staff_expiry_state(owner_id,dirty) VALUES(OLD.owner_id,1) ON CONFLICT(owner_id) DO UPDATE SET dirty=1; END;

CREATE TRIGGER IF NOT EXISTS nx_expiry_task_insert AFTER INSERT ON tasks
  WHEN (json_extract(NEW.task_data,'$.autoKey') IN (
 'staff-expiry-'||json_extract(NEW.task_data,'$.staff')||'-warning',
 'staff-expiry-'||json_extract(NEW.task_data,'$.staff')||'-due',
 'staff-expiry:'||json_extract(NEW.task_data,'$.staff')||':'||json_extract(NEW.task_data,'$.due')
 ))
  BEGIN INSERT INTO nx_staff_expiry_state(owner_id,dirty) VALUES(NEW.owner_id,1) ON CONFLICT(owner_id) DO UPDATE SET dirty=1; END;

CREATE TRIGGER IF NOT EXISTS nx_expiry_task_update AFTER UPDATE OF task_data,status,due_date ON tasks
  WHEN (json_extract(OLD.task_data,'$.autoKey') IN (
 'staff-expiry-'||json_extract(OLD.task_data,'$.staff')||'-warning',
 'staff-expiry-'||json_extract(OLD.task_data,'$.staff')||'-due',
 'staff-expiry:'||json_extract(OLD.task_data,'$.staff')||':'||json_extract(OLD.task_data,'$.due')
 )) OR (json_extract(NEW.task_data,'$.autoKey') IN (
 'staff-expiry-'||json_extract(NEW.task_data,'$.staff')||'-warning',
 'staff-expiry-'||json_extract(NEW.task_data,'$.staff')||'-due',
 'staff-expiry:'||json_extract(NEW.task_data,'$.staff')||':'||json_extract(NEW.task_data,'$.due')
 ))
  BEGIN INSERT INTO nx_staff_expiry_state(owner_id,dirty) VALUES(NEW.owner_id,1) ON CONFLICT(owner_id) DO UPDATE SET dirty=1; END;

CREATE TRIGGER IF NOT EXISTS nx_expiry_task_delete AFTER DELETE ON tasks
  WHEN (json_extract(OLD.task_data,'$.autoKey') IN (
 'staff-expiry-'||json_extract(OLD.task_data,'$.staff')||'-warning',
 'staff-expiry-'||json_extract(OLD.task_data,'$.staff')||'-due',
 'staff-expiry:'||json_extract(OLD.task_data,'$.staff')||':'||json_extract(OLD.task_data,'$.due')
 ))
  BEGIN INSERT INTO nx_staff_expiry_state(owner_id,dirty) VALUES(OLD.owner_id,1) ON CONFLICT(owner_id) DO UPDATE SET dirty=1; END;

CREATE TABLE IF NOT EXISTS nx_admin_login_transfer(owner_id TEXT PRIMARY KEY REFERENCES users(id),old_sub TEXT NOT NULL,session_id TEXT NOT NULL,new_email TEXT NOT NULL,state_hash TEXT NOT NULL,expires_at INTEGER NOT NULL);
