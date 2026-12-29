import type { ColumnType, Generated } from 'kysely';

type Timestamp = ColumnType<Date, Date | string, Date | string>;
type CreatedAt = ColumnType<Date, Date | undefined, never>;
type UpdatedAt = ColumnType<Date, Date | undefined, Date>;

export type AccessRole = 'viewer' | 'editor' | 'owner';
export type WorkspaceKind = 'personal' | 'team';
export type PageKind = 'text' | 'drawing';

/** Written by Better Auth. The rest of the app only reads it. */
interface UserTable {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image: string | null;
  createdAt: CreatedAt;
  updatedAt: UpdatedAt;
}

interface UserSettingsTable {
  user_id: string;
  time_zone: Generated<string>;
}

interface WorkspacesTable {
  id: Generated<string>;
  kind: WorkspaceKind;
  name: string;
  cover: unknown;
  created_by: string;
  created_at: CreatedAt;
  deleted_at: Timestamp | null;
}

interface WorkspaceMembersTable {
  workspace_id: string;
  user_id: string;
  role: AccessRole;
  invite_id: string | null;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

interface PagesTable {
  id: string;
  workspace_id: string;
  parent_id: string | null;
  sort_key: string;
  kind: PageKind;
  title: Generated<string>;
  preview: Generated<string>;
  cover: unknown;
  schema_version: number;
  created_by: string;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
  deleted_at: Timestamp | null;
  /** The page whose deletion removed this one: itself or a page around it. */
  deleted_with: string | null;
}

interface AppliedCommandsTable {
  command_id: string;
  user_id: string;
  result: ColumnType<unknown, string>;
  applied_at: CreatedAt;
}

interface PageUpdatesTable {
  /** Postgres sends bigint as text, because JavaScript numbers can't hold all of them. */
  id: ColumnType<string, never, never>;
  page_id: string;
  author_id: string | null;
  update: Buffer;
  created_at: CreatedAt;
}

interface PageSnapshotsTable {
  page_id: string;
  state: Buffer;
  generation: ColumnType<string, number | string>;
  compacted_at: CreatedAt;
}

interface PageMembersTable {
  page_id: string;
  user_id: string;
  role: AccessRole;
  invite_id: string | null;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

interface PagePinsTable {
  user_id: string;
  page_id: string;
}

export interface Schema {
  user: UserTable;
  user_settings: UserSettingsTable;
  workspaces: WorkspacesTable;
  workspace_members: WorkspaceMembersTable;
  pages: PagesTable;
  page_members: PageMembersTable;
  page_pins: PagePinsTable;
  applied_commands: AppliedCommandsTable;
  page_updates: PageUpdatesTable;
  page_snapshots: PageSnapshotsTable;
}
