import { describe, expect, test } from 'vitest';
import * as Y from 'yjs';
import {
  changeTask,
  copyTask,
  createDue,
  createTask,
  getBody,
  getTasks,
  listTasks,
  readTask,
  setDue,
} from '../src/index';

const friday = createDue({ day: '2027-01-08', zone: 'Asia/Kolkata' });
const monday = createDue({ day: '2027-01-11', zone: 'Asia/Kolkata' });

function sync(a: Y.Doc, b: Y.Doc): void {
  const [fromA, fromB] = [Y.encodeStateAsUpdate(a), Y.encodeStateAsUpdate(b)];
  Y.applyUpdate(a, fromB);
  Y.applyUpdate(b, fromA);
}

function docWithTask(): Y.Doc {
  const doc = new Y.Doc();
  createTask(doc, 't1', 'asha');
  return doc;
}

function copyOf(doc: Y.Doc): Y.Doc {
  const copy = new Y.Doc();
  Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc));
  return copy;
}

function taskBlock(taskId: string, text: string, ...nested: Y.XmlElement[]): Y.XmlElement {
  const item = new Y.XmlElement('taskItem');
  item.setAttribute('taskId', taskId);
  const paragraph = new Y.XmlElement('paragraph');
  paragraph.insert(0, [new Y.XmlText(text)]);
  item.insert(0, [paragraph, ...nested]);
  return item;
}

describe('task fields', () => {
  test('a new task is open, belongs to its creator and reminds at the due time', () => {
    expect(readTask(docWithTask(), 't1')).toEqual({
      done: false,
      assignee: 'asha',
      remind: 'at-due',
      due: null,
      otherDues: [],
    });
  });

  test('changes to different fields made apart are both kept', () => {
    const asha = docWithTask();
    const ben = copyOf(asha);
    changeTask(asha, 't1', { done: true });
    changeTask(ben, 't1', { remind: '1h' });
    sync(asha, ben);
    expect(readTask(ben, 't1')).toMatchObject({ done: true, remind: '1h' });
  });

  test('damaged fields fall back to their defaults', () => {
    const doc = docWithTask();
    getTasks(doc).set('t1/done', 'yes');
    getTasks(doc).set('t1/due/x', { at: 'soon' });
    expect(readTask(doc, 't1')).toMatchObject({ done: false, due: null });
  });
});

describe('due date conflicts', () => {
  test('a new date replaces the one before it', () => {
    const doc = docWithTask();
    setDue(doc, 't1', friday, 'asha', 'a');
    setDue(doc, 't1', monday, 'asha', 'b');
    expect(readTask(doc, 't1')).toMatchObject({ due: { value: monday }, otherDues: [] });
  });

  test('dates set apart are both kept, and both devices use the same one', () => {
    const asha = docWithTask();
    const ben = copyOf(asha);
    setDue(asha, 't1', friday, 'asha', 'b');
    setDue(ben, 't1', monday, 'ben', 'a');
    sync(asha, ben);
    const task = readTask(asha, 't1');
    expect(task).toEqual(readTask(ben, 't1'));
    expect(task.due).toEqual({ id: 'a', value: monday, by: 'ben' });
    expect(task.otherDues).toEqual([{ id: 'b', value: friday, by: 'asha' }]);
  });

  test('choosing a date ends the conflict on both devices', () => {
    const asha = docWithTask();
    const ben = copyOf(asha);
    setDue(asha, 't1', friday, 'asha', 'a');
    setDue(ben, 't1', monday, 'ben', 'b');
    sync(asha, ben);
    setDue(ben, 't1', friday, 'ben', 'c');
    sync(asha, ben);
    expect(readTask(asha, 't1')).toMatchObject({ due: { value: friday }, otherDues: [] });
  });

  test('the same date set twice is no conflict', () => {
    const asha = docWithTask();
    const ben = copyOf(asha);
    setDue(asha, 't1', friday, 'asha', 'a');
    setDue(ben, 't1', friday, 'ben', 'b');
    sync(asha, ben);
    expect(readTask(asha, 't1').otherDues).toEqual([]);
  });

  test('removing a date does not remove one that was set meanwhile', () => {
    const asha = docWithTask();
    setDue(asha, 't1', friday, 'asha', 'a');
    const ben = copyOf(asha);
    setDue(asha, 't1', null, 'asha', 'b');
    setDue(ben, 't1', monday, 'ben', 'c');
    sync(asha, ben);
    expect(readTask(asha, 't1')).toMatchObject({ due: { value: monday }, otherDues: [] });
  });
});

describe('tasks in a page', () => {
  test('are listed in order with their own text, nested ones too', () => {
    const doc = new Y.Doc();
    const list = new Y.XmlElement('taskList');
    const inner = new Y.XmlElement('taskList');
    getBody(doc).insert(0, [list]);
    inner.insert(0, [taskBlock('t2', 'Call Ben')]);
    list.insert(0, [taskBlock('t1', 'Plan the move', inner), taskBlock('t3', 'Pack')]);
    changeTask(doc, 't2', { done: true });
    expect(listTasks(doc).map(({ id, text, done }) => [id, text, done])).toEqual([
      ['t1', 'Plan the move', false],
      ['t2', 'Call Ben', true],
      ['t3', 'Pack', false],
    ]);
  });

  test('leave out tasks whose block was deleted', () => {
    expect(listTasks(docWithTask())).toEqual([]);
  });

  test('a copy has the same fields and changes on its own', () => {
    const doc = docWithTask();
    setDue(doc, 't1', friday, 'asha', 'a');
    changeTask(doc, 't1', { remind: '1d' });
    copyTask(doc, 't1', 't2');
    setDue(doc, 't2', monday, 'asha', 'b');
    expect(readTask(doc, 't1')).toMatchObject({ due: { value: friday }, remind: '1d' });
    expect(readTask(doc, 't2')).toMatchObject({ due: { value: monday }, remind: '1d' });
  });
});
