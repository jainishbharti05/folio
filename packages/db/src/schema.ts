import type { ColumnType, Generated } from 'kysely';

type Timestamp = ColumnType<Date, Date | string, Date | string>;
type CreatedAt = ColumnType<Date, Date | undefined, never>;
type UpdatedAt = ColumnType<Date, Date | undefined, Date>;

export type AccessRole = 'viewer' | 'editor' | 'owner';
export type WorkspaceKind = 'personal' | 'team';
export type PageKind = 'text' | 'drawing' | 'tasks' | 'post';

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

/** Also Better Auth's. The tokens in it are encrypted, and only Better Auth reads them. */
interface AccountTable {
  id: string;
  userId: string;
  providerId: string;
  scope: string | null;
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
  merged_updates: ColumnType<string, number | string | undefined>;
  compacted_at: CreatedAt;
}

interface PageChangesTable {
  id: ColumnType<string, never, never>;
  page_id: string;
  created_at: CreatedAt;
}

export type ReminderStatus = 'scheduled' | 'dispatched' | 'missed' | 'cancelled';
export type DeliveryStatus = 'pending' | 'sending' | 'sent' | 'failed' | 'skipped';

interface TasksTable {
  page_id: string;
  task_id: string;
  body: string;
  done: boolean;
  assignee_id: string | null;
  due_at: Timestamp | null;
  due_on: ColumnType<Date, string, string> | null;
  time_zone: string | null;
  due_conflict: Generated<boolean>;
  remind_at: Timestamp | null;
}

interface RemindersTable {
  id: Generated<string>;
  page_id: string;
  task_id: string;
  user_id: string;
  fire_at: Timestamp;
  generation: Generated<number>;
  status: ReminderStatus;
}

interface PushSubscriptionsTable {
  id: Generated<string>;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  device_label: string;
  created_at: CreatedAt;
  last_success_at: Timestamp | null;
}

interface NotificationDeliveriesTable {
  id: Generated<string>;
  reminder_id: string;
  generation: number;
  subscription_id: string;
  status: Generated<DeliveryStatus>;
  attempts: Generated<number>;
  next_attempt_at: ColumnType<Date, Date | undefined, Date>;
  last_error: string | null;
  sent_at: Timestamp | null;
}

interface ImagesTable {
  page_id: string;
  id: string;
  uploaded_by: string | null;
  sha256: Buffer;
  width: number;
  height: number;
  byte_size: number;
  created_at: CreatedAt;
  unreferenced_since: ColumnType<Date | null, Date | null | undefined, Date | null>;
}

interface PageMembersTable {
  page_id: string;
  user_id: string;
  role: AccessRole;
  created_at: CreatedAt;
  updated_at: UpdatedAt;
}

interface PageLinksTable {
  page_id: string;
  token: string;
  created_by: string;
  created_at: CreatedAt;
}

interface AwaitedPeopleTable {
  email: string;
  /** One of the two is set. */
  page_id: string | null;
  workspace_id: string | null;
  role: AccessRole;
  invited_by: string;
  created_at: CreatedAt;
}

interface InvitesTable {
  id: Generated<string>;
  workspace_id: string;
  role: AccessRole;
  token_hash: Buffer;
  created_by: string;
  created_at: CreatedAt;
  expires_at: Timestamp;
  revoked_at: Timestamp | null;
}

interface PagePinsTable {
  user_id: string;
  page_id: string;
}

interface PostsTable {
  id: Generated<string>;
  page_id: string;
  public_id: string;
  slug: string;
  current_revision_id: string | null;
  first_published_at: ColumnType<Date | null, Date | null | undefined, Date | null>;
}

interface PostRevisionsTable {
  id: string;
  post_id: string | null;
  published_by: string | null;
  edit_count: ColumnType<string, string, never>;
  files: string[];
  created_at: CreatedAt;
  delete_after: Timestamp | null;
}

export interface Schema {
  user: UserTable;
  account: AccountTable;
  user_settings: UserSettingsTable;
  workspaces: WorkspacesTable;
  workspace_members: WorkspaceMembersTable;
  pages: PagesTable;
  page_members: PageMembersTable;
  page_links: PageLinksTable;
  awaited_people: AwaitedPeopleTable;
  invites: InvitesTable;
  page_pins: PagePinsTable;
  applied_commands: AppliedCommandsTable;
  page_updates: PageUpdatesTable;
  page_snapshots: PageSnapshotsTable;
  page_changes: PageChangesTable;
  tasks: TasksTable;
  images: ImagesTable;
  posts: PostsTable;
  post_revisions: PostRevisionsTable;
  reminders: RemindersTable;
  push_subscriptions: PushSubscriptionsTable;
  notification_deliveries: NotificationDeliveriesTable;
}
