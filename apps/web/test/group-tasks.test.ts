import { createDue } from '@folio/document';
import type { ListedTask } from '@folio/sync-client';
import { describe, expect, test } from 'vitest';
import { groupByPerson, groupTasks } from '../src/tasks/group-tasks';

const zone = 'Asia/Kolkata';
/** Tuesday 29 December 2026, 15:00 in Kolkata. */
const viewer = { now: Date.UTC(2026, 11, 29, 9, 30), zone };

function task(text: string, day?: string, time?: string): ListedTask {
  const value = day && createDue({ day, zone, ...(time && { time }) });
  return {
    pageId: 'p',
    workspaceId: 'w',
    isInNote: true,
    canEdit: true,
    id: text,
    text,
    done: false,
    assignee: 'asha',
    remind: 'at-due',
    due: value ? { id: 'a', by: 'asha', value } : null,
    otherDues: [],
  };
}

describe('grouping tasks', () => {
  test('groups come in order of time, and empty ones are left out', () => {
    const groups = groupTasks(
      [
        task('Someday'),
        task('Evening', '2026-12-29', '20:00'),
        task('Late', '2026-12-28'),
        task('Whole day', '2026-12-29'),
        task('Soon', '2026-12-31'),
      ],
      viewer,
    );
    expect(groups.map(({ name, tasks }) => [name, tasks.map(({ text }) => text)])).toEqual([
      ['Overdue', ['Late']],
      ['Today', ['Whole day', 'Evening']],
      ['This week', ['Soon']],
      ['No date', ['Someday']],
    ]);
  });
});

test('by person: this one first, and tasks of people who left are not lost', () => {
  const by = (text: string, assignee: string | null) => ({ ...task(text), assignee });
  const people = [
    { id: 'asha', name: 'Asha', role: 'owner' as const },
    { id: 'ben', name: 'Ben', role: 'editor' as const },
  ];
  const tasks = [by('Old', 'chloe'), by('Free', null), by('Signs', 'asha'), by('Forms', 'ben')];
  const groups = groupByPerson(tasks, people, 'ben');
  expect(groups.map(({ name, tasks: found }) => [name, found[0]?.text])).toEqual([
    ['Ben (you)', 'Forms'],
    ['Asha', 'Signs'],
    ['Nobody', 'Free'],
    ['No longer in the team', 'Old'],
  ]);
});
