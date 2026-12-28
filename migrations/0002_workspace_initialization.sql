
INSERT INTO nx_workspaces (
  id, name, created_by
) VALUES (
  'nexura-main',
  'NEXURA',
  (
    SELECT id FROM users
    WHERE role = 'super_admin'
    AND (SELECT COUNT(*) FROM users WHERE role='super_admin' AND status='active' AND google_sub IS NOT NULL AND length(trim(google_sub))>0)=1
    AND status = 'active'
    AND google_sub IS NOT NULL
    AND length(trim(google_sub)) > 0
  )
);

INSERT INTO nx_workspace_members (
  workspace_id, user_id, role
) VALUES (
  'nexura-main',
  (
    SELECT created_by FROM nx_workspaces
    WHERE id = 'nexura-main'
  ),
  'owner'
);
