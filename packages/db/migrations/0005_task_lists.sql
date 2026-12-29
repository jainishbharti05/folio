-- Up Migration

-- Tasks that are not in a note are in a page of kind 'tasks', one per workspace. It has the id
-- of its workspace, so two devices that both make it while offline make the same page.
ALTER TABLE pages DROP CONSTRAINT pages_kind_check;
ALTER TABLE pages ADD CONSTRAINT pages_kind_check CHECK (kind IN ('text', 'drawing', 'tasks'));
ALTER TABLE pages ADD CONSTRAINT pages_task_list_id_check
  CHECK ((kind = 'tasks') = (id = workspace_id));

-- Down Migration

DELETE FROM pages WHERE kind = 'tasks';
ALTER TABLE pages DROP CONSTRAINT pages_task_list_id_check;
ALTER TABLE pages DROP CONSTRAINT pages_kind_check;
ALTER TABLE pages ADD CONSTRAINT pages_kind_check CHECK (kind IN ('text', 'drawing'));
