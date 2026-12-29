import type { ListedTask } from '@folio/sync-client';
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

function dueAt({ due }: ListedTask): number {
  return due?.value.at ?? 0;
}
