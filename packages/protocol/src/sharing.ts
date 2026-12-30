import { z } from 'zod';
import { roleSchema } from './http';

/** Who can open what, and how more people get in. Owners see and change it. */

/** Nobody becomes an owner in one step. Another owner does that once they are in. */
export const guestRoleSchema = z.enum(['viewer', 'editor']);
export type GuestRole = z.infer<typeof guestRoleSchema>;

export const INVITE_DAYS = 7;
export const INVITE_PATH = '/invite/';

const inviteSchema = z.object({
  id: z.uuid(),
  role: guestRoleSchema,
  expiresAt: z.iso.datetime(),
});
export type InviteLink = z.infer<typeof inviteSchema>;

export const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());

const waitingSchema = z.object({ email: z.string(), role: guestRoleSchema });
export type WaitingPerson = z.infer<typeof waitingSchema>;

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
  /** They have no account yet, and get in when they sign in with this address. */
  waiting: z.array(waitingSchema),
  /** Only for a team: the links that still work. Their addresses were shown once. */
  invites: z.array(inviteSchema),
  /** Only for a note: the path that anyone can read it at, without an account. */
  publicPath: z.string().nullable(),
});
export type Sharing = z.infer<typeof sharingSchema>;
export type SharedPerson = Sharing['people'][number];

export const newPersonSchema = z.object({ email: emailSchema, role: guestRoleSchema });
/** `has-access` means that they can do as much already, for example through the team. */
export const addedPersonSchema = z.object({ result: z.enum(['added', 'has-access', 'waiting']) });
export type AddedPerson = z.infer<typeof addedPersonSchema>['result'];
export const stopWaitingSchema = z.object({ email: emailSchema });

/** In the body and not in the address, because addresses end up in logs. */
export const peopleSearchSchema = z.object({ query: z.string().trim().max(100) });
export const suggestedPeopleSchema = z.object({
  people: z.array(z.object({ name: z.string(), email: z.string() })),
  /**
   * `off` means that this server isn't set up for it, `available` that this person hasn't allowed
   * it yet, and `failed` that Google didn't answer.
   */
  googleContacts: z.enum(['off', 'available', 'connected', 'failed']),
});
export type SuggestedPeople = z.infer<typeof suggestedPeopleSchema>;
export type SuggestedPerson = SuggestedPeople['people'][number];

/** What Folio asks Google for: the saved contacts, and the people someone wrote emails to. */
export const GOOGLE_CONTACT_SCOPES = [
  'https://www.googleapis.com/auth/contacts.readonly',
  'https://www.googleapis.com/auth/contacts.other.readonly',
] as const;

export const publicLinkSchema = z.object({ isOn: z.boolean() });
/** Notes that anyone with the address can read. */
export const SHARED_NOTE_PATH = '/s';

export const newInviteSchema = z.object({ role: guestRoleSchema });
/** The only time the token leaves the server. */
export const createdInviteSchema = inviteSchema.extend({ token: z.string() });
export type CreatedInvite = z.infer<typeof createdInviteSchema>;

/** Null takes the access away. */
export const roleChangeSchema = z.object({ role: roleSchema.nullable() });

/** In the body and not in the address, because addresses end up in logs. */
export const inviteTokenSchema = z.object({ token: z.string().regex(/^[\w-]{43}$/) });

/** An invite to a team. */
export const inviteOfferSchema = z.discriminatedUnion('state', [
  z.object({
    state: z.literal('open'),
    name: z.string(),
    /** Checked where it is drawn. */
    cover: z.unknown(),
    role: guestRoleSchema,
    invitedBy: z.string(),
  }),
  z.object({ state: z.literal('ended'), invitedBy: z.string() }),
  z.object({ state: z.literal('unknown') }),
]);
export type InviteOffer = z.infer<typeof inviteOfferSchema>;

/** Where to go after joining. */
export const joinedSchema = z.object({ teamId: z.uuid() });
