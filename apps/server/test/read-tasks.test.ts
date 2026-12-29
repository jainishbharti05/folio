import { changeTask, createDue, createTask, setDue } from '@folio/document';
import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import * as Y from 'yjs';
import { readTasks } from '../src/worker/read-tasks';

const due = createDue({ day: '2027-01-08', time: '15:00', zone: 'Asia/Kolkata' });

/** A page with one task line per id. */
function page(...tasks: { id: string; text?: string }[]): Y.Doc {
  const doc = new Y.Doc();
  for (const { id, text = 'Call the printer' } of tasks) {
    const block = new Y.XmlElement('taskItem');
    block.setAttribute('taskId', id);
    const line = new Y.XmlElement('paragraph');
    line.insert(0, [new Y.XmlText(text)]);
    block.insert(0, [line]);
    doc.getXmlFragment('body').push([block]);
  }
  return doc;
}

function read(doc: Y.Doc) {
  return readTasks([Y.encodeStateAsUpdate(doc)]);
}

test('a task with a time', () => {
  const id = randomUUID();
  const doc = page({ id });
  createTask(doc, id, 'asha');
  setDue(doc, id, due, 'asha', 'a');
  changeTask(doc, id, { remind: '1h' });
  expect(read(doc)).toEqual([
    {
      id,
      body: 'Call the printer',
      done: false,
      assigneeId: 'asha',
      due: { at: new Date('2027-01-08T09:30:00Z'), onDay: null, timeZone: 'Asia/Kolkata' },
      hasDueConflict: false,
      remindAt: new Date('2027-01-08T08:30:00Z'),
    },
  ]);
});

test('a task for a whole day is stored as the day in its own zone', () => {
  const id = randomUUID();
  const doc = page({ id });
  setDue(doc, id, createDue({ day: '2027-01-08', zone: 'Pacific/Auckland' }), 'asha', 'a');
  expect(read(doc)[0]).toMatchObject({
    due: { at: null, onDay: '2027-01-08', timeZone: 'Pacific/Auckland' },
    remindAt: new Date('2027-01-07T20:00:00Z'),
  });
});

test('a page with odd content never stops the worker', () => {
  const twice = randomUUID();
  const doc = page(
    { id: 'not-a-uuid' },
    { id: twice, text: 'first' },
    { id: twice, text: 'second' },
    { id: randomUUID(), text: `zero\0byte ${'long '.repeat(500)}` },
  );
  doc.getMap('tasks').set(`${twice}/due/a`, { value: { ...due, at: 8.64e15 }, by: 'asha' });
  const tasks = read(doc);
  expect(tasks.map(({ body }) => body.slice(0, 9))).toEqual(['first', 'zerobyte ']);
  expect(tasks[1]?.body.length).toBeLessThanOrEqual(500);
  expect(tasks[0]?.due).toBeNull();
});
