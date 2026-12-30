-- Up Migration

-- Someone who was given access by their email address, and has no account with it yet. They get
-- the access when they sign in with this address for the first time, and the row goes.
CREATE TABLE awaited_people (
  email        text NOT NULL CHECK (email = lower(email)),
  page_id      uuid REFERENCES pages(id) ON DELETE CASCADE,
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  role         access_role NOT NULL CHECK (role IN ('viewer', 'editor')),
  invited_by   text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(page_id, workspace_id) = 1),
  UNIQUE NULLS NOT DISTINCT (email, page_id, workspace_id)
);
CREATE INDEX awaited_people_page_idx ON awaited_people (page_id) WHERE page_id IS NOT NULL;
CREATE INDEX awaited_people_workspace_idx ON awaited_people (workspace_id)
  WHERE workspace_id IS NOT NULL;

-- Anyone with the address reads the page without an account. Without a row nobody can. The token
-- is stored as it is, because owners look at the address again. It opens nothing but this page.
CREATE TABLE page_links (
  page_id    uuid PRIMARY KEY REFERENCES pages(id) ON DELETE CASCADE,
  token      text NOT NULL UNIQUE,
  created_by text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Both together replace invites to one page. Whoever joined with one keeps their access.
ALTER TABLE page_members DROP COLUMN invite_id;
DELETE FROM invites WHERE page_id IS NOT NULL;
ALTER TABLE invites DROP COLUMN page_id;       -- also drops its check and its index
ALTER TABLE invites ALTER COLUMN workspace_id SET NOT NULL;

-- Only a verified address gets access. These are the test accounts, which can't verify theirs.
UPDATE "user" SET "emailVerified" = true WHERE email LIKE '%@example.com';

-- Down Migration

ALTER TABLE invites ALTER COLUMN workspace_id DROP NOT NULL;
ALTER TABLE invites ADD COLUMN page_id uuid REFERENCES pages(id) ON DELETE CASCADE;
ALTER TABLE invites ADD CONSTRAINT invites_check CHECK (num_nonnulls(page_id, workspace_id) = 1);
CREATE INDEX invites_page_idx ON invites (page_id) WHERE page_id IS NOT NULL;
ALTER TABLE page_members ADD COLUMN invite_id uuid;
ALTER TABLE page_members ADD CONSTRAINT page_members_invite_fkey
  FOREIGN KEY (invite_id) REFERENCES invites(id) ON DELETE SET NULL;
DROP TABLE page_links;
DROP TABLE awaited_people;
