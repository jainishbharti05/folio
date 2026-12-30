import {
  accountSchema,
  commandResultSchema,
  pageListSchema,
  pushRegisteredSchema,
  pushSettingsSchema,
  pushTestResultSchema,
  signInOptionsSchema,
  signInRedirectSchema,
  type Account,
  type PushRegistration,
  type PushSettings,
  type PushTestResult,
  type SignInOptions,
  type SignInProvider,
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

/** Returns the address of the provider's sign-in page. */
export async function startSignIn(provider: SignInProvider): Promise<string> {
  const response = await send('/api/auth/sign-in/social', {
    provider,
    callbackURL: '/',
    errorCallbackURL: `/?sign-in-failed=${provider}`,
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
  listPages: async () => pageListSchema.parse(await sendSignedIn('/api/pages')).pages,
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

export function openSyncSocket(): WebSocket {
  return new WebSocket(new URL(SYNC_PATH, window.location.href.replace(/^http/, 'ws')));
}
