import { expect, test } from 'vitest';
import { peopleWithAccess } from '../src/data/access';

test('someone in the team and in the note has the stronger of the two roles', () => {
  const team = {
    people: [
      { id: 'b', name: 'Ben', role: 'viewer' as const },
      { id: 'a', name: 'Asha', role: 'owner' as const },
    ],
  };
  const page = {
    people: [
      { id: 'a', name: 'Asha', role: 'viewer' as const },
      { id: 'b', name: 'Ben', role: 'editor' as const },
      { id: 'c', name: 'Chloe', role: 'viewer' as const },
    ],
  };
  expect(peopleWithAccess(page, team).map(({ id, role }) => [id, role])).toEqual([
    ['a', 'owner'],
    ['b', 'editor'],
    ['c', 'viewer'],
  ]);
});
