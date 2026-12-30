import type { Cover } from '@folio/document';
import {
  accountSchema,
  addedPersonSchema,
  createdInviteSchema,
  createdTeamSchema,
  postCheckSchema,
  publishedPostSchema,
  GOOGLE_CONTACT_SCOPES,
  inviteOfferSchema,
  joinedSchema,
  sharingSchema,
  commandResultSchema,
  pageListSchema,
  pushRegisteredSchema,
  pushSettingsSchema,
  pushTestResultSchema,
  signInOptionsSchema,
  signInRedirectSchema,
  suggestedPeopleSchema,
  type Account,
  type AddedPerson,
  type CreatedInvite,
  type InviteOffer,
  type GuestRole,
  type PostCheck,
  type Role,
  type Sharing,
  type PushRegistration,
  type PushSettings,
  type PushTestResult,
  type SignInOptions,
  type SignInProvider,
  type SuggestedPeople,
  SYNC_PATH,
} from '@folio/protocol';
import { createImageApi, SignedOut, type ServerApi } from '@folio/sync-client';

/** The server could not be reached, or answered in a way the app does not understand. */
export class ServerUnavailable extends Error {}

async function sendRequest(path: string, init?: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch (cause) {
    throw new ServerUnavailable('No connection to the server.', { cause });
  }
  if (response.status >= 500)
    throw new ServerUnavailable(`The server answered ${response.status}.`);
  return response;
}

function send(path: string, body?: object): Promise<Response> {
  if (!body) return sendRequest(path);
  const headers = { 'content-type': 'application/json' };
  return sendRequest(path, { method: 'POST', headers, body: JSON.stringify(body) });
}

/** Null means this browser is not signed in. */
export async function fetchAccount(): Promise<Account | null> {
  const response = await send('/api/account');
  return response.status === 401 ? null : accountSchema.parse(await response.json());
}

export async function fetchSignInOptions(): Promise<SignInOptions> {
  return signInOptionsSchema.parse(await (await send('/api/sign-in-options')).json());
}

/** Returns the address of the provider's sign-in page. It sends people back to `returnTo`. */
export async function startSignIn(provider: SignInProvider, returnTo: string): Promise<string> {
  const response = await send('/api/auth/sign-in/social', {
    provider,
    callbackURL: returnTo,
    errorCallbackURL: `${returnTo}?sign-in-failed=${provider}`,
  });
  return signInRedirectSchema.parse(await response.json()).url;
}

/** False means that the password is wrong. */
export async function signInAsDevelopmentUser(key: string, password: string): Promise<boolean> {
  const response = await send('/api/development/sign-in', { key, password });
  if (response.status === 403) return false;
  if (!response.ok) throw new ServerUnavailable('Development sign-in was refused.');
  return true;
}

export async function endSession(): Promise<void> {
  await send('/api/auth/sign-out', {});
}

async function sendSignedIn(path: string, body?: object): Promise<unknown> {
  const response = await send(path, body);
  if (response.status === 401) throw new SignedOut();
  if (!response.ok) throw new ServerUnavailable(`The server answered ${response.status}.`);
  return response.json();
}

export const syncApi: ServerApi = {
  readList: async () => pageListSchema.parse(await sendSignedIn('/api/pages')),
  sendCommand: async (command) =>
    commandResultSchema.parse(await sendSignedIn('/api/page-commands', command)),
  ...createImageApi(sendRequest),
};

/** Which devices get reminders. */
export const pushApi = {
  read: async (): Promise<PushSettings> =>
    pushSettingsSchema.parse(await sendSignedIn('/api/push')),
  register: async (device: PushRegistration): Promise<string> =>
    pushRegisteredSchema.parse(await sendSignedIn('/api/push/devices', device)).id,
  remove: async (id: string): Promise<void> => {
    await sendSignedIn(`/api/push/devices/${id}/remove`, {});
  },
  test: async (id: string): Promise<PushTestResult['result']> =>
    pushTestResultSchema.parse(await sendSignedIn(`/api/push/devices/${id}/test`, {})).result,
};

/** What can be shared: one note, or everything in a team. */
export interface SharedPlace {
  type: 'page' | 'team';
  id: string;
}

const pathOf = ({ type, id }: SharedPlace) => `/api/${type}s/${id}`;

/** Who can open a note, or everything in a team. */
export const sharingApi = {
  read: async (place: SharedPlace): Promise<Sharing> =>
    sharingSchema.parse(await sendSignedIn(`${pathOf(place)}/sharing`)),
  /** Null takes the access away. */
  setRole: async (place: SharedPlace, userId: string, role: Role | null): Promise<void> => {
    await sendSignedIn(`${pathOf(place)}/people/${userId}`, { role });
  },
  /** Someone without an account gets in when they sign in with this address. */
  add: async (place: SharedPlace, email: string, role: GuestRole): Promise<AddedPerson> =>
    addedPersonSchema.parse(await sendSignedIn(`${pathOf(place)}/people`, { email, role })).result,
  stopWaitingFor: async (place: SharedPlace, email: string): Promise<void> => {
    await sendSignedIn(`${pathOf(place)}/waiting/remove`, { email });
  },
  /** While it is on, anyone with the address can read the note. */
  setPublicLink: async (pageId: string, isOn: boolean): Promise<void> => {
    await sendSignedIn(`/api/pages/${pageId}/public-link`, { isOn });
  },
};

/** Who someone may want to share with. */
export const peopleApi = {
  search: async (query: string): Promise<SuggestedPeople> =>
    suggestedPeopleSchema.parse(await sendSignedIn('/api/people/search', { query })),
  /** The address where Google asks for the permission. It sends people back to `returnTo`. */
  askForGoogleContacts: async (returnTo: string): Promise<string> => {
    const answer = await sendSignedIn('/api/auth/link-social', {
      provider: 'google',
      scopes: GOOGLE_CONTACT_SCOPES,
      // Only with both does Google let the server go on reading them after an hour.
      additionalParams: { access_type: 'offline', prompt: 'consent' },
      callbackURL: returnTo,
      errorCallbackURL: returnTo,
      disableRedirect: true,
    });
    return signInRedirectSchema.parse(answer).url;
  },
};

export const teamApi = {
  /** Returns the id of the new team. */
  create: async (name: string, cover: Cover): Promise<string> =>
    createdTeamSchema.parse(await sendSignedIn('/api/teams', { name, cover })).id,
  rename: async (teamId: string, name: string): Promise<void> => {
    await sendSignedIn(`/api/teams/${teamId}`, { name });
  },
  /** The server compares the name, so nobody deletes a team by a slip. */
  delete: async (teamId: string, name: string): Promise<void> => {
    await sendSignedIn(`/api/teams/${teamId}/delete`, { name });
  },
  /** Moves a note, with everything inside it, to the top level of another workspace. */
  moveNote: async (pageId: string, to: { workspaceId: string; sortKey: string }): Promise<void> => {
    await sendSignedIn(`/api/pages/${pageId}/workspace`, to);
  },
};

/** Turning a note into a post. Every answer comes from the server's copy of the note. */
export const blogApi = {
  check: async (pageId: string): Promise<PostCheck> =>
    postCheckSchema.parse(await sendSignedIn(`/api/pages/${pageId}/post`)),
  /** The path where everyone can read it, or null if it isn't published. Works signed out. */
  findPublished: async (pageId: string): Promise<string | null> => {
    const response = await send(`/api/posts/${encodeURIComponent(pageId)}`);
    return response.ok ? publishedPostSchema.parse(await response.json()).path : null;
  },
  previewPath: (pageId: string): string => `/api/pages/${pageId}/post/preview`,
  saveDraft: async (pageId: string, slug: string): Promise<void> => {
    await sendSignedIn(`/api/pages/${pageId}/post/draft`, { slug });
  },
  publish: async (pageId: string, slug: string): Promise<void> => {
    await sendSignedIn(`/api/pages/${pageId}/post/publish`, { slug });
  },
  unpublish: async (pageId: string): Promise<void> => {
    await sendSignedIn(`/api/pages/${pageId}/post/unpublish`, {});
  },
};

/** Links that let people join a team. */
export const inviteApi = {
  create: async (teamId: string, role: GuestRole): Promise<CreatedInvite> =>
    createdInviteSchema.parse(await sendSignedIn(`/api/teams/${teamId}/invites`, { role })),
  /** Works without being signed in. */
  look: async (token: string): Promise<InviteOffer> => {
    const response = await send('/api/invites/look', { token });
    if (!response.ok) throw new ServerUnavailable(`The server answered ${response.status}.`);
    return inviteOfferSchema.parse(await response.json());
  },
  /** Returns the id of the team. */
  accept: async (token: string): Promise<string> =>
    joinedSchema.parse(await sendSignedIn('/api/invites/accept', { token })).teamId,
  revoke: async (inviteId: string): Promise<void> => {
    await sendSignedIn(`/api/invites/${inviteId}/revoke`, {});
  },
};

export function openSyncSocket(): WebSocket {
  return new WebSocket(new URL(SYNC_PATH, window.location.href.replace(/^http/, 'ws')));
}
