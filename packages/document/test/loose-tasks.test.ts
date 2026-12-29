import { expect, test } from 'vitest';
import * as Y from 'yjs';
import {
  addTask,
  createDue,
  createPageState,
  DEFAULT_COVER,
  listTasks,
  removeTask,
  renameTask,
  setDue,
} from '../src/index';

function taskList(): Y.Doc {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, createPageState(DEFAULT_COVER));
  return doc;
}
const texts = (doc: Y.Doc) => listTasks(doc).map(({ text }) => text);

test('a task can be added without an editor, and belongs to its creator', () => {
  const doc = taskList();
  addTask(doc, { id: 't1', text: 'Buy stamps', assignee: 'asha' });
  addTask(doc, { id: 't2', text: 'Call Ben', assignee: 'asha' });
  expect(listTasks(doc)).toMatchObject([
    { id: 't1', text: 'Buy stamps', assignee: 'asha', done: false },
    { id: 't2', text: 'Call Ben' },
  ]);
});

test('new words from two people at once are both kept', () => {
  const [asha, ben] = [taskList(), new Y.Doc()];
  addTask(asha, { id: 't1', text: 'Buy stamps', assignee: 'asha' });
  Y.applyUpdate(ben, Y.encodeStateAsUpdate(asha));
  renameTask(asha, 't1', 'Buy ten stamps');
  renameTask(ben, 't1', 'Buy stamps today');
  Y.applyUpdate(asha, Y.encodeStateAsUpdate(ben));
  expect(texts(asha)).toEqual(['Buy ten stamps today']);
});

test('a removed task that is added again has its date back', () => {
  const doc = taskList();
  const due = createDue({ day: '2027-01-08', zone: 'Asia/Kolkata' });
  addTask(doc, { id: 't1', text: 'Buy stamps', assignee: 'asha' });
  addTask(doc, { id: 't2', text: 'Call Ben', assignee: 'asha' });
  setDue(doc, 't1', due, 'asha', 'd1');
  removeTask(doc, 't1');
  expect(texts(doc)).toEqual(['Call Ben']);
  addTask(doc, { id: 't1', text: 'Buy stamps', assignee: 'asha' });
  expect(listTasks(doc)[1]).toMatchObject({ text: 'Buy stamps', due: { value: due } });
});

test('changing a task that is gone does nothing', () => {
  const doc = taskList();
  renameTask(doc, 'gone', 'Text');
  removeTask(doc, 'gone');
  expect(texts(doc)).toEqual([]);
});
