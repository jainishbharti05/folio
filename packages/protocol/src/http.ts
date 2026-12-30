import { z } from 'zod';
import { postSchema } from './posts';

/** HTTP messages shared by the app and the server. Both sides check them with these schemas. */

export const signInOptionsSchema = z.object({
  providers: z.array(z.enum(['google', 'github'])),
  /** Fixed test people. Empty unless development sign-in is on. */
  developmentUsers: z.array(z.object({ key: z.string(), name: z.string() })),
  /** They need the password from the server's .env. */
  developmentPassword: z.boolean(),
});
export type SignInOptions = z.infer<typeof signInOptionsSchema>;
export type SignInProvider = SignInOptions['providers'][number];

/** The provider's sign-in page, where the browser goes next. */
export const signInRedirectSchema = z.object({ url: z.url() });

export const accountSchema = z.object({
  user: z.object({
    id: z.string(),
    name: z.string(),
    email: z.string(),
    image: z.string().nullable(),
  }),
  workspaces: z.array(
    z.object({
      id: z.uuid(),
      kind: z.enum(['personal', 'team']),
      name: z.string(),
      role: z.enum(['viewer', 'editor', 'owner']),
    }),
  ),
});
export type Account = z.infer<typeof accountSchema>;
export type Workspace = Account['workspaces'][number];

export const developmentSignInSchema = z.object({
  key: z.string(),
  password: z.string().default(''),
});

export const roleSchema = z.enum(['viewer', 'editor', 'owner']);
/** `tasks` holds the tasks of a workspace that are not in a note. `post` was started in the blog. */
const kindSchema = z.enum(['text', 'drawing', 'tasks', 'post']);
/** Positions among pages with the same parent, from the fractional-indexing library. */
export const sortKeySchema = z.string().regex(/^[\dA-Za-z]{1,200}$/);

const pageChangeSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('create'),
      pageId: z.uuid(),
      workspaceId: z.uuid(),
      parentId: z.uuid().nullable(),
      sortKey: sortKeySchema,
      kind: kindSchema,
      schemaVersion: z.number().int().positive(),
    })
    .refine(({ kind, pageId, workspaceId }) => (kind === 'tasks') === (pageId === workspaceId), {
      error: 'A task list, and nothing else, has the id of its workspace.',
    }),
  z.object({
    type: z.literal('move'),
    pageId: z.uuid(),
    parentId: z.uuid().nullable(),
    sortKey: sortKeySchema,
  }),
  z.object({ type: z.literal('delete'), pageId: z.uuid() }),
  z.object({ type: z.literal('restore'), pageId: z.uuid() }),
  z.object({ type: z.literal('pin'), pageId: z.uuid(), isPinned: z.boolean() }),
]);
export type PageChange = z.infer<typeof pageChangeSchema>;

/** A change to the page list. The device makes the id, so the server can ignore a repeat. */
export const pageCommandSchema = z.object({ id: z.uuid(), change: pageChangeSchema });
export type PageCommand = z.infer<typeof pageCommandSchema>;

/** A refusal is final. Sending the same command again gets the same answer. */
export const commandResultSchema = z.discriminatedUnion('applied', [
  z.object({ applied: z.literal(true) }),
  z.object({
    applied: z.literal(false),
    reason: z.enum(['no-access', 'id-taken', 'would-loop']),
  }),
]);
export type CommandResult = z.infer<typeof commandResultSchema>;

const personSchema = z.object({ id: z.string(), name: z.string(), role: roleSchema });

const listedWorkspaceSchema = z.object({
  id: z.uuid(),
  kind: z.enum(['personal', 'team']),
  name: z.string(),
  /** Checked where it is drawn. */
  cover: z.unknown(),
  role: roleSchema,
  people: z.array(personSchema),
});
export type ListedWorkspace = z.infer<typeof listedWorkspaceSchema>;

/** Deleted pages can be restored for this long. Then the worker deletes them for good. */
export const KEEP_DELETED_DAYS = 30;

const deletedPageSchema = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  kind: kindSchema,
  title: z.string(),
  /** Checked where it is drawn. */
  cover: z.unknown(),
  deletedAt: z.iso.datetime(),
  /** Deleted with it, and they come back with it. */
  pagesInside: z.number().int(),
});
export type ListedDeletedPage = z.infer<typeof deletedPageSchema>;

export const pageListSchema = z.object({
  /** The workspaces that this person is a member of. */
  workspaces: z.array(listedWorkspaceSchema),
  pages: z.array(
    z.object({
      id: z.uuid(),
      workspaceId: z.uuid(),
      parentId: z.uuid().nullable(),
      sortKey: z.string(),
      kind: kindSchema,
      title: z.string(),
      preview: z.string(),
      /** Checked where it is drawn. Null until the first edit arrives. */
      cover: z.unknown(),
      schemaVersion: z.number().int(),
      role: roleSchema,
      /** By this person, for themselves. */
      isPinned: z.boolean(),
      createdAt: z.iso.datetime(),
      updatedAt: z.iso.datetime(),
      headTag: z.string(),
      /** Whom this one page is shared with, and in a personal workspace also its owner. */
      people: z.array(personSchema),
      /** Null if nobody started to publish it. Only its owners are told. */
      post: postSchema.nullable(),
    }),
  ),
  /** What this person can restore. */
  deletedPages: z.array(deletedPageSchema),
});
export type PageListing = z.infer<typeof pageListSchema>;
export type ListedPage = z.infer<typeof pageListSchema>['pages'][number];
export type PersonWithRole = z.infer<typeof personSchema>;
