-- Up Migration

CREATE TYPE access_role AS ENUM ('viewer', 'editor', 'owner');  -- order matters: greatest() picks the stronger

-- Everyone gets one personal workspace. Team workspaces arrive in phase 4.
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
  kind           text NOT NULL CHECK (kind IN ('text', 'drawing')),
  title          text NOT NULL DEFAULT '',    -- title, preview and cover are copies from the
  preview        text NOT NULL DEFAULT '',    -- document, so lists need not open it
  cover          jsonb,
  schema_version integer NOT NULL CHECK (schema_version > 0),
  created_by     text NOT NULL REFERENCES "user"(id),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  deleted_at     timestamptz,
  UNIQUE (workspace_id, id),
  -- A parent must be in the same workspace. Cycles are rejected in the move command.
  FOREIGN KEY (workspace_id, parent_id) REFERENCES pages (workspace_id, id),
  CHECK (parent_id IS DISTINCT FROM id)
);
CREATE INDEX pages_tree_idx ON pages (workspace_id, parent_id, sort_key) WHERE deleted_at IS NULL;

-- One page shared with one person, on top of what their workspace role gives.
CREATE TABLE page_members (
  page_id    uuid NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  user_id    text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  role       access_role NOT NULL,
  invite_id  uuid,                            -- which invite granted access, if any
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

-- Down Migration

DROP TABLE page_pins;
DROP FUNCTION effective_role(uuid, text);
DROP TABLE page_members, pages, workspace_members, workspaces;
DROP TYPE access_role;
