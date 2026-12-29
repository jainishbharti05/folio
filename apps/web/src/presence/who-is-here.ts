import type { Other } from '@folio/sync-client';

export interface PersonHere {
  id: string;
  name: string;
  /** This person, with the page open somewhere else too. */
  isMe: boolean;
}

/** One entry per person, however many tabs they have open. Others first, then me. */
export function whoIsHere(others: readonly Other[], myId: string): PersonHere[] {
  const people = new Map(others.map(({ person }) => [person.id, person]));
  return Array.from(people.values(), (person) => ({ ...person, isMe: person.id === myId })).sort(
    (a, b) => Number(a.isMe) - Number(b.isMe) || a.name.localeCompare(b.name),
  );
}
