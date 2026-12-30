-- Up Migration

-- A link that gives a role on one page or in one team, never both. It works for any number of
-- people until it expires or is revoked. The access it gave stays.
CREATE TABLE invites (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id      uuid REFERENCES pages(id) ON DELETE CASCADE,
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  -- Never owner, so a link that gets into the wrong hands can't give the page away.
  role         access_role NOT NULL CHECK (role IN ('viewer', 'editor')),
  token_hash   bytea NOT NULL UNIQUE,         -- SHA-256 of the token; the token itself is never stored
  created_by   text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL,
  revoked_at   timestamptz,
  CHECK (num_nonnulls(page_id, workspace_id) = 1)
);
CREATE INDEX invites_page_idx ON invites (page_id) WHERE page_id IS NOT NULL;
CREATE INDEX invites_workspace_idx ON invites (workspace_id) WHERE workspace_id IS NOT NULL;
ALTER TABLE page_members ADD CONSTRAINT page_members_invite_fkey
  FOREIGN KEY (invite_id) REFERENCES invites(id) ON DELETE SET NULL;
ALTER TABLE workspace_members ADD CONSTRAINT workspace_members_invite_fkey
  FOREIGN KEY (invite_id) REFERENCES invites(id) ON DELETE SET NULL;

-- Down Migration

ALTER TABLE workspace_members DROP CONSTRAINT workspace_members_invite_fkey;
ALTER TABLE page_members DROP CONSTRAINT page_members_invite_fkey;
DROP TABLE invites;
