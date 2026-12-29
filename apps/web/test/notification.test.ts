import type { PushMessage } from '@folio/protocol';
import { expect, test } from 'vitest';
import { describeMessage } from '../src/service-worker/notification';

const viewer = { now: Date.parse('2027-01-08T09:30:00Z'), zone: 'Asia/Kolkata', locale: 'en-GB' };
const reminder: PushMessage = {
  type: 'reminder',
  tag: 'reminder-1-1',
  body: 'Call the printer',
  pageId: 'page',
  taskId: 'task',
  isInNote: true,
  dueAt: '2027-01-08T09:30:00.000Z',
  dueOn: null,
  isOverdue: false,
};

test('the task comes first, then when it is due', () => {
  expect(describeMessage(reminder, viewer)).toEqual({
    title: 'Call the printer',
    text: 'Due today 15:00',
    tag: 'reminder-1-1',
    path: '/notes/page?task=task',
  });
});

test('a task without a note opens in Tasks', () => {
  expect(describeMessage({ ...reminder, isInNote: false }, viewer).path).toBe('/tasks?task=task');
});

test('a reminder that comes late says so', () => {
  expect(describeMessage({ ...reminder, isOverdue: true }, viewer).text).toBe(
    'Was due today 15:00',
  );
});

test('a day without a time', () => {
  const message = { ...reminder, dueAt: null, dueOn: '2027-01-09' };
  expect(describeMessage(message, viewer).text).toBe('Due tomorrow');
});

test('a task without text', () => {
  expect(describeMessage({ ...reminder, body: '' }, viewer).title).toBe('Untitled task');
});

test('a message this version does not know still shows something', () => {
  expect(describeMessage({ type: 'from the future' }, viewer)).toMatchObject({
    title: 'Folio has a reminder for you',
    path: '/reminders',
  });
});
