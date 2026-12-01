
ALTER TABLE tasks ADD COLUMN revision
INTEGER NOT NULL DEFAULT 1
CHECK (
  typeof(revision) = 'integer'
  AND revision BETWEEN 1 AND 9007199254740991
);

CREATE INDEX IF NOT EXISTS nx_tasks_owner_id_idx
ON tasks(owner_id, id);

CREATE TRIGGER IF NOT EXISTS nx_tasks_revision_update
AFTER UPDATE OF title, description, status,
due_date, task_data ON tasks
FOR EACH ROW
BEGIN
  UPDATE tasks
  SET revision = OLD.revision + 1
  WHERE id = NEW.id;
END;
