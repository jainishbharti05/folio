-- Up Migration

-- A page of kind 'post' was started on the Blog screen. It has text like a note, but it is listed
-- in the blog and not among the notes. A note can still be published and stays a note.
ALTER TABLE pages DROP CONSTRAINT pages_kind_check;
ALTER TABLE pages ADD CONSTRAINT pages_kind_check
  CHECK (kind IN ('text', 'drawing', 'tasks', 'post'));

-- Down Migration

UPDATE pages SET kind = 'text' WHERE kind = 'post';
ALTER TABLE pages DROP CONSTRAINT pages_kind_check;
ALTER TABLE pages ADD CONSTRAINT pages_kind_check CHECK (kind IN ('text', 'drawing', 'tasks'));
