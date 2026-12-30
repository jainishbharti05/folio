import { searchKnownPeople, type Database } from '@folio/db';
import { peopleSearchSchema, type SuggestedPeople, type SuggestedPerson } from '@folio/protocol';
import type { FastifyInstance } from 'fastify';
import type { GoogleContacts } from '../contacts/google-contacts';
import { requireUser } from './access';

interface PeopleRoutesOptions {
  db: Database;
  /** Null if signing in with Google isn't set up on this server. */
  contacts: GoogleContacts | null;
}

const MOST_SUGGESTIONS = 8;

/** Who someone may want to share with: people they already share with, and their contacts. */
export function registerPeopleRoutes(
  app: FastifyInstance,
  { db, contacts }: PeopleRoutesOptions,
): void {
  app.post(
    '/api/people/search',
    { config: { access: 'signed-in' } },
    async (request, reply): Promise<SuggestedPeople> => {
      const body = peopleSearchSchema.safeParse(request.body);
      if (!body.success) return reply.code(400).send({ error: 'This text is too long.' });
      const { query } = body.data;
      const user = requireUser(request);
      const [known, google] = await Promise.all([
        searchKnownPeople(db, user.id, query, MOST_SUGGESTIONS),
        contacts?.search(user.id, query) ?? { state: 'off' as const, people: [] },
      ]);
      // The first one with an address wins, so names from Folio come before those from Google.
      const byEmail = new Map<string, SuggestedPerson>();
      for (const person of [...known, ...google.people]) {
        if (person.email !== user.email.toLowerCase() && !byEmail.has(person.email)) {
          byEmail.set(person.email, person);
        }
      }
      const people = [...byEmail.values()].slice(0, MOST_SUGGESTIONS);
      return { people, googleContacts: google.state };
    },
  );
}
