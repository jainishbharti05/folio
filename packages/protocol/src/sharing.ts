import { z } from 'zod';
import { roleSchema } from './http';

/** Who can open what, and the links that let more people in. Owners see and change it. */

/** A link never makes someone an owner. Another owner does that once they have joined. */
export const linkRoleSchema = z.enum(['viewer', 'editor']);
export type LinkRole = z.infer<typeof linkRoleSchema>;

export const INVITE_DAYS = 7;
export const INVITE_PATH = '/invite/';

const inviteSchema = z.object({
  id: z.uuid(),
  role: linkRoleSchema,
  expiresAt: z.iso.datetime(),
});
export type InviteLink = z.infer<typeof inviteSchema>;

export const sharingSchema = z.object({
  people: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      email: z.string(),
      role: roleSchema,
      /** False for the person whose own notes this one is among. */
      canChange: z.boolean(),
    }),
  ),
  /** The links that still work. Their addresses were shown once, when they were made. */
  invites: z.array(inviteSchema),
});
export type Sharing = z.infer<typeof sharingSchema>;
export type SharedPerson = Sharing['people'][number];

export const newInviteSchema = z.object({ role: linkRoleSchema });
/** The only time the token leaves the server. */
export const createdInviteSchema = inviteSchema.extend({ token: z.string() });
export type CreatedInvite = z.infer<typeof createdInviteSchema>;

/** Null takes the access away. */
export const roleChangeSchema = z.object({ role: roleSchema.nullable() });

/** In the body and not in the address, because addresses end up in logs. */
export const inviteTokenSchema = z.object({ token: z.string().regex(/^[\w-]{43}$/) });

export const inviteOfferSchema = z.discriminatedUnion('state', [
  z.object({
    state: z.literal('open'),
    type: z.enum(['page', 'team']),
    name: z.string(),
    /** Checked where it is drawn. */
    cover: z.unknown(),
    role: linkRoleSchema,
    invitedBy: z.string(),
  }),
  z.object({ state: z.literal('ended'), invitedBy: z.string() }),
  z.object({ state: z.literal('unknown') }),
]);
export type InviteOffer = z.infer<typeof inviteOfferSchema>;

/** Where to go after joining. */
export const joinedSchema = z.object({ type: z.enum(['page', 'team']), id: z.uuid() });
export type Joined = z.infer<typeof joinedSchema>;
