import { findGoogleAccount, type Database } from '@folio/db';
import { GOOGLE_CONTACT_SCOPES, type SuggestedPeople, type SuggestedPerson } from '@folio/protocol';
import type { FastifyBaseLogger } from 'fastify';
import { z } from 'zod';
import type { Auth } from '../auth';

/** Saved contacts, and people someone only wrote emails to. Google keeps them apart. */
const SEARCHES = [
  'https://people.googleapis.com/v1/people:searchContacts',
  'https://people.googleapis.com/v1/otherContacts:search',
];
const PER_SEARCH = 10;
/** The person is waiting for suggestions, and can type the address instead. */
const PATIENCE_MS = 4_000;

const answerSchema = z.object({
  results: z
    .array(
      z.object({
        person: z.object({
          names: z.array(z.object({ displayName: z.string().optional() })).optional(),
          emailAddresses: z.array(z.object({ value: z.string().optional() })).optional(),
        }),
      }),
    )
    .default([]),
});

interface FoundContacts {
  state: SuggestedPeople['googleContacts'];
  people: SuggestedPerson[];
}

/** Google no longer takes the token, for example because the permission was withdrawn. */
class NotAllowed extends Error {}

/** Looks people up in the Google contacts of whoever allowed it. Nothing of it is stored. */
export class GoogleContacts {
  readonly #db: Database;
  readonly #auth: Auth;
  readonly #log: FastifyBaseLogger;

  constructor(db: Database, auth: Auth, log: FastifyBaseLogger) {
    this.#db = db;
    this.#auth = auth;
    this.#log = log;
  }

  /** An empty text finds nobody. Google asks for it first, so that it has the contacts ready. */
  async search(userId: string, query: string): Promise<FoundContacts> {
    const account = await findGoogleAccount(this.#db, userId);
    if (!account || !GOOGLE_CONTACT_SCOPES.every((scope) => account.scopes.includes(scope))) {
      return { state: 'available', people: [] };
    }
    const token = await this.#readToken(userId, account.id);
    if (!token) return { state: 'available', people: [] };
    try {
      const found = await Promise.all(SEARCHES.map((address) => ask(address, token, query)));
      return { state: 'connected', people: found.flat() };
    } catch (error) {
      if (error instanceof NotAllowed) return { state: 'available', people: [] };
      this.#log.warn({ err: error }, 'Google contacts could not be searched');
      return { state: 'failed', people: [] };
    }
  }

  /** Null if Google doesn't renew it, so the person has to allow it again. */
  async #readToken(userId: string, accountId: string): Promise<string | null> {
    try {
      const { accessToken } = await this.#auth.api.getAccessToken({ body: { accountId, userId } });
      return accessToken;
    } catch (error) {
      this.#log.info({ err: error }, 'The permission to read Google contacts has ended');
      return null;
    }
  }
}

async function ask(address: string, token: string, query: string): Promise<SuggestedPerson[]> {
  const url = new URL(address);
  url.searchParams.set('query', query);
  url.searchParams.set('readMask', 'names,emailAddresses');
  url.searchParams.set('pageSize', String(PER_SEARCH));
  const response = await fetch(url, {
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(PATIENCE_MS),
  });
  if (response.status === 401) throw new NotAllowed();
  if (!response.ok) throw new Error(`Google answered ${response.status}: ${await response.text()}`);
  return answerSchema
    .parse(await response.json())
    .results.flatMap(({ person }) =>
      (person.emailAddresses ?? []).flatMap(({ value }) =>
        value ? [{ name: person.names?.[0]?.displayName ?? '', email: value.toLowerCase() }] : [],
      ),
    );
}
