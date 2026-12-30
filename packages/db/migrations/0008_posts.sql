-- Up Migration

-- How many updates a snapshot was made of, in all compactions together. With the updates that
-- are stored next to it, this counts the edits of a page, so a post can tell if there are more.
ALTER TABLE page_snapshots ADD COLUMN merged_updates bigint NOT NULL DEFAULT 0;

-- A post is a copy of a page. Its files are in the object store, in a folder per revision.
CREATE TABLE posts (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id             uuid NOT NULL UNIQUE REFERENCES pages(id) ON DELETE CASCADE,
  public_id           text NOT NULL UNIQUE CHECK (public_id ~ '^[a-z0-9]{10}$'),
  slug                text NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) <= 80),
  -- NULL means that nobody can read it: a draft, or unpublished.
  current_revision_id uuid,
  -- NULL means that it is still a draft.
  first_published_at  timestamptz
);

CREATE TABLE post_revisions (
  id           uuid PRIMARY KEY,
  -- NULL once the post itself is gone. The files are still to be deleted.
  post_id      uuid REFERENCES posts(id) ON DELETE SET NULL,
  published_by text REFERENCES "user"(id) ON DELETE SET NULL,
  -- The edits of the page that are in it.
  edit_count   bigint NOT NULL,
  -- Names in the object store. Written before the files, so none is ever left behind.
  files        text[] NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  -- Until then its files can be read. NULL while it is the one that readers get.
  delete_after timestamptz,
  UNIQUE (post_id, id)
);
CREATE INDEX post_revisions_cleanup_idx ON post_revisions (delete_after)
  WHERE delete_after IS NOT NULL;
-- What readers get must belong to the same post.
ALTER TABLE posts ADD CONSTRAINT posts_current_revision_fkey
  FOREIGN KEY (id, current_revision_id) REFERENCES post_revisions (post_id, id);

-- Down Migration

ALTER TABLE posts DROP CONSTRAINT posts_current_revision_fkey;
DROP TABLE post_revisions;
DROP TABLE posts;
ALTER TABLE page_snapshots DROP COLUMN merged_updates;
