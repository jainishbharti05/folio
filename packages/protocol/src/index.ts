import { z } from 'zod';

/** HTTP messages shared by the app and the server. Both sides check them with these schemas. */

export const signInOptionsSchema = z.object({
  providers: z.array(z.enum(['google', 'github'])),
  /** Fixed test people. Empty unless development sign-in is on. */
  developmentUsers: z.array(z.object({ key: z.string(), name: z.string() })),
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

export const developmentSignInSchema = z.object({ key: z.string() });
