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
}
