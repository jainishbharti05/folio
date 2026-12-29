import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { Auth } from './auth';

export const DEVELOPMENT_USERS = [
  { key: 'asha', name: 'Asha Rao' },
  { key: 'ben', name: 'Ben Okafor' },
] as const;

/** Takes the same time for every wrong password, so the time gives nothing away. */
export function isDevelopmentPassword(given: string | undefined, expected: string): boolean {
  const hash = (text: string) => createHash('sha256').update(text).digest();
  return timingSafeEqual(hash(given ?? ''), hash(expected));
}

/** Signs in a fixed test person, creating the account on first use. Null if the key is unknown. */
export async function signInDevelopmentUser(
  auth: Auth,
  authSecret: string,
  key: string,
): Promise<Response | null> {
  const user = DEVELOPMENT_USERS.find((candidate) => candidate.key === key);
  if (!user) return null;

  const credentials = {
    email: `${user.key}@example.com`,
    password: createHmac('sha256', authSecret).update(user.key).digest('hex'),
  };
  const signIn = () => auth.api.signInEmail({ body: credentials, asResponse: true });

  const response = await signIn();
  if (response.ok) return response;
  await auth.api.signUpEmail({ body: { ...credentials, name: user.name }, asResponse: true });
  return signIn();
}
