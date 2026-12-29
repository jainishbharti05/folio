import {
  accountSchema,
  signInOptionsSchema,
  signInRedirectSchema,
  type Account,
  type SignInOptions,
  type SignInProvider,
} from '@folio/protocol';

/** The server could not be reached, or answered in a way the app does not understand. */
export class ServerUnavailable extends Error {}

async function send(path: string, body?: object): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...(body && {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    });
  } catch (cause) {
    throw new ServerUnavailable('No connection to the server.', { cause });
  }
  if (response.status >= 500)
    throw new ServerUnavailable(`The server answered ${response.status}.`);
  return response;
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

export async function signInAsDevelopmentUser(key: string): Promise<void> {
  const response = await send('/api/development/sign-in', { key });
  if (!response.ok) throw new ServerUnavailable('Development sign-in was refused.');
}

export async function endSession(): Promise<void> {
  await send('/api/auth/sign-out', {});
}
