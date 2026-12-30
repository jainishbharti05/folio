-- Planned Postgres schema (Postgres 16 or later). This is a design document;
-- phase 1 turns it into migrations, adding each phase's tables when that phase starts.
-- All instants are timestamptz (stored as UTC). A user's zone is an IANA name such as Asia/Kolkata.

-- ---------------------------------------------------------------- identity
-- Better Auth owns "user", "session", "account" and "verification" and generates
-- their DDL. This stub shows only the columns other tables rely on.
CREATE TABLE "user" (
  id    text PRIMARY KEY,
  name  text NOT NULL,
  email text NOT NULL UNIQUE,
  image text
);

CREATE TABLE user_settings (
  user_id   text PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
  time_zone text NOT NULL DEFAULT 'UTC'
);

-- ------------------------------------------------------ workspace and pages (phase 1)
CREATE TYPE access_role AS ENUM ('viewer', 'editor', 'owner');  -- order matters: greatest() picks the stronger

-- Everyone gets one personal workspace. Team workspaces are created by people (phase 4).
CREATE TABLE workspaces (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind       text NOT NULL CHECK (kind IN ('personal', 'team')),
  name       text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  cover      jsonb,                           -- pattern, palette and seed
  created_by text NOT NULL REFERENCES "user"(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE UNIQUE INDEX one_personal_workspace_idx ON workspaces (created_by) WHERE kind = 'personal';

-- A member can open every page in the workspace with this role.
-- A personal workspace has exactly one row here: its owner.
CREATE TABLE workspace_members (
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id      text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  role         access_role NOT NULL,
  invite_id    uuid,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, user_id)
);
CREATE INDEX workspace_members_user_idx ON workspace_members (user_id);

CREATE TABLE pages (
  id             uuid PRIMARY KEY,            -- made on the client, so pages can be created offline
  workspace_id   uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  parent_id      uuid,
  sort_key       text COLLATE "C" NOT NULL,   -- fractional index; "C" makes the order match JavaScript
  kind           text NOT NULL CHECK (kind IN ('text', 'drawing', 'tasks', 'post')),
                 -- 'tasks': the tasks that are not in a note
  title          text NOT NULL DEFAULT '',    -- title, preview and cover are copies from the
  preview        text NOT NULL DEFAULT '',    -- document, so lists need not open it
  cover          jsonb,
  schema_version integer NOT NULL CHECK (schema_version > 0),
  created_by     text NOT NULL REFERENCES "user"(id),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  deleted_at     timestamptz,
  deleted_with   uuid,                        -- the page whose deletion removed this one
  CHECK ((deleted_at IS NULL) = (deleted_with IS NULL)),
  UNIQUE (workspace_id, id),
  -- A parent must be in the same workspace. Cycles are rejected in the move command.
  FOREIGN KEY (workspace_id, parent_id) REFERENCES pages (workspace_id, id),
  CHECK ((kind = 'tasks') = (id = workspace_id)),  -- one task list per workspace
  CHECK (parent_id IS DISTINCT FROM id)
);
CREATE INDEX pages_tree_idx ON pages (workspace_id, parent_id, sort_key) WHERE deleted_at IS NULL;

-- One page shared with one person, on top of what their workspace role gives.
CREATE TABLE page_members (
  page_id    uuid NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  user_id    text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  role       access_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (page_id, user_id)
);
CREATE INDEX page_members_user_idx ON page_members (user_id, page_id);

-- The only definition of "what may this person do on this page". NULL means no access.
CREATE FUNCTION effective_role(p_page uuid, p_user text) RETURNS access_role
LANGUAGE sql STABLE AS $$
  SELECT greatest(wm.role, pm.role)           -- greatest() ignores NULLs
  FROM pages p
  JOIN workspaces w ON w.id = p.workspace_id AND w.deleted_at IS NULL
  LEFT JOIN workspace_members wm ON wm.workspace_id = p.workspace_id AND wm.user_id = p_user
  LEFT JOIN page_members pm ON pm.page_id = p.id AND pm.user_id = p_user
  WHERE p.id = p_page AND p.deleted_at IS NULL
$$;

-- Personal, per account: pinned notes.
CREATE TABLE page_pins (
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  page_id uuid NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, page_id)
);

-- Page-list commands already applied, so a retry after a lost response does nothing.
CREATE TABLE applied_commands (
  command_id uuid PRIMARY KEY,
  user_id    text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  result     jsonb NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now()
);

-- ------------------------------------------------- document storage (phase 1)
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
  merged_updates bigint NOT NULL DEFAULT 0,   -- how many edits it was made of, in all compactions
  compacted_at timestamptz NOT NULL DEFAULT now()
);

-- Work queue: "this page changed, refresh what is derived from it".
-- Append-only, so a slow worker never blocks an edit. The worker deletes the ids it read.
CREATE TABLE page_changes (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  page_id    uuid NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX page_changes_page_idx ON page_changes (page_id, id);

-- ------------------------------------------------- tasks and reminders (phase 2)
-- Derived from the documents. Can be dropped and rebuilt at any time.
CREATE TABLE tasks (
  page_id      uuid NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  task_id      uuid NOT NULL,
  body         text NOT NULL,
  done         boolean NOT NULL,
  assignee_id  text REFERENCES "user"(id) ON DELETE SET NULL,
  due_at       timestamptz,                   -- due at a time
  due_on       date,                          -- due on a day
  time_zone    text,                          -- zone the due date was chosen in
  due_conflict boolean NOT NULL DEFAULT false,
  remind_at    timestamptz,
  PRIMARY KEY (page_id, task_id),
  CHECK (due_at IS NULL OR due_on IS NULL),
  CHECK ((due_at IS NULL AND due_on IS NULL) = (time_zone IS NULL))
);
CREATE INDEX tasks_assignee_idx ON tasks (assignee_id) WHERE NOT done;

CREATE TABLE reminders (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id    uuid NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  task_id    uuid NOT NULL,
  user_id    text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  fire_at    timestamptz NOT NULL,
  generation integer NOT NULL DEFAULT 1,      -- goes up when fire_at or user_id changes
  status     text NOT NULL CHECK (status IN ('scheduled', 'dispatched', 'missed', 'cancelled')),
  -- No foreign key to tasks: tasks is rebuildable, reminder history is not.
  UNIQUE (page_id, task_id)
);
CREATE INDEX reminders_due_idx ON reminders (fire_at) WHERE status = 'scheduled';

CREATE TABLE push_subscriptions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  endpoint        text NOT NULL UNIQUE,       -- one per browser on one device
  p256dh          text NOT NULL,
  auth            text NOT NULL,
  device_label    text NOT NULL,              -- "Chrome on Mac", shown in settings
  created_at      timestamptz NOT NULL DEFAULT now(),
  last_success_at timestamptz
);
CREATE INDEX push_subscriptions_user_idx ON push_subscriptions (user_id);

CREATE TABLE notification_deliveries (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reminder_id     uuid NOT NULL REFERENCES reminders(id) ON DELETE CASCADE,
  generation      integer NOT NULL,
  subscription_id uuid NOT NULL REFERENCES push_subscriptions(id) ON DELETE CASCADE,
  status          text NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'sending', 'sent', 'failed', 'skipped')),
  attempts        integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),  -- also the lease expiry while 'sending'
  last_error      text,
  sent_at         timestamptz,
  UNIQUE (reminder_id, generation, subscription_id)
);
CREATE INDEX deliveries_ready_idx ON notification_deliveries (next_attempt_at)
  WHERE status IN ('pending', 'sending');

-- ------------------------------------------------- images (phase 3)
CREATE TABLE images (
  page_id            uuid NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  id                 uuid NOT NULL,           -- made on the client; a copy on another page keeps it
  uploaded_by        text REFERENCES "user"(id) ON DELETE SET NULL,
  sha256             bytea NOT NULL CHECK (octet_length(sha256) = 32),
  width              integer NOT NULL CHECK (width > 0),
  height             integer NOT NULL CHECK (height > 0),
  byte_size          integer NOT NULL CHECK (byte_size > 0),
  created_at         timestamptz NOT NULL DEFAULT now(),
  unreferenced_since timestamptz DEFAULT now(), -- set while no block uses it; deleted 30 days later
  PRIMARY KEY (page_id, id)
);
CREATE INDEX images_cleanup_idx ON images (unreferenced_since) WHERE unreferenced_since IS NOT NULL;

-- ------------------------------------------------- sharing and publishing (phase 4)
-- Someone who was given access by their address, and has no account with it yet. The first sign-in
-- with this address turns the row into a membership.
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

-- Anyone with the address reads the page without an account. Without a row nobody can.
CREATE TABLE page_links (
  page_id    uuid PRIMARY KEY REFERENCES pages(id) ON DELETE CASCADE,
  token      text NOT NULL UNIQUE,            -- as it is, because owners look at the address again
  created_by text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Links that let people join a team.
CREATE TABLE invites (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  role         access_role NOT NULL CHECK (role IN ('viewer', 'editor')),
  token_hash   bytea NOT NULL UNIQUE,         -- SHA-256 of the token; the token itself is never stored
  created_by   text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL,
  revoked_at   timestamptz
);
CREATE INDEX invites_workspace_idx ON invites (workspace_id) WHERE workspace_id IS NOT NULL;
ALTER TABLE workspace_members ADD FOREIGN KEY (invite_id) REFERENCES invites(id) ON DELETE SET NULL;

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
