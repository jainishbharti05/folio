-- Up Migration

-- Which deletion removed this page: its own, or that of a page around it. Restoring the
-- same page brings back exactly the pages that went with it.
ALTER TABLE pages ADD COLUMN deleted_with uuid;
ALTER TABLE pages ADD CONSTRAINT pages_deleted_together
  CHECK ((deleted_at IS NULL) = (deleted_with IS NULL));

-- Page-list commands already applied, so a retry after a lost response does nothing.
CREATE TABLE applied_commands (
  command_id uuid PRIMARY KEY,
  user_id    text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  result     jsonb NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now()
);

-- Every edit, in the order it was stored. Compaction moves old rows into the snapshot.
CREATE TABLE page_updates (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  page_id    uuid NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  author_id  text REFERENCES "user"(id) ON DELETE SET NULL,
  update     bytea NOT NULL,                  -- one Yjs update
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX page_updates_page_idx ON page_updates (page_id, id);

CREATE TABLE page_snapshots (
  page_id      uuid PRIMARY KEY REFERENCES pages(id) ON DELETE CASCADE,
  state        bytea NOT NULL,                -- Y.encodeStateAsUpdate of the merged document
  generation   bigint NOT NULL CHECK (generation > 0),  -- goes up by one per compaction
  compacted_at timestamptz NOT NULL DEFAULT now()
);

-- Down Migration

DROP TABLE page_snapshots, page_updates, applied_commands;
ALTER TABLE pages DROP COLUMN deleted_with;
