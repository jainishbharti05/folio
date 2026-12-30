import type { ListedTask, Workspace } from '@folio/sync-client';
import { NOBODY } from './assignee-words';
import { DUE_GROUPS, groupByDue, type DueGroup, type Viewer } from '../data/task-dates';

export interface TaskGroup {
  name: DueGroup;
  tasks: ListedTask[];
}

/** Groups without tasks are left out. Within a group, the earliest comes first. */
export function groupTasks(tasks: readonly ListedTask[], viewer: Viewer): TaskGroup[] {
  const groups = Map.groupBy(tasks, (task) => groupByDue(task.due?.value ?? null, viewer));
  return DUE_GROUPS.flatMap((name) => {
    const found = groups.get(name);
    return found ? [{ name, tasks: found.toSorted((a, b) => dueAt(a) - dueAt(b)) }] : [];
  });
}

export interface PersonGroup {
  /** A user id, or a word for who isn't there. */
  id: string;
  name: string;
  tasks: ListedTask[];
}

/** This person first, then the others by name, then what nobody in the team does. */
export function groupByPerson(
  tasks: readonly ListedTask[],
  people: Workspace['people'],
  myId: string,
): PersonGroup[] {
  const known = new Set(people.map(({ id }) => id));
  const byPerson = Map.groupBy(tasks, ({ assignee }) => {
    if (assignee === null) return 'nobody';
    return known.has(assignee) ? assignee : 'gone';
  });
  const names = [
    ...people
      .toSorted((a, b) => Number(b.id === myId) - Number(a.id === myId))
      .map(({ id, name }) => ({ id, name: id === myId ? `${name} (you)` : name })),
    { id: 'nobody', name: NOBODY },
    { id: 'gone', name: 'No longer in the team' },
  ];
  return names.flatMap(({ id, name }) => {
    const found = byPerson.get(id);
    return found
      ? [{ id, name, tasks: found.toSorted((a, b) => dueOrLast(a) - dueOrLast(b)) }]
      : [];
  });
}

function dueOrLast({ due }: ListedTask): number {
  return due?.value.at ?? Number.MAX_SAFE_INTEGER;
}

function dueAt({ due }: ListedTask): number {
  return due?.value.at ?? 0;
}
