import { getSchema } from '@tiptap/core';
import { Fragment, Slice, type Node } from '@tiptap/pm/model';
import { EditorState, type Transaction } from '@tiptap/pm/state';
import { describe, expect, test } from 'vitest';
import { contentExtensions, fixBlockIds, readNewBlocks } from '../src/content/index';

const schema = getSchema(contentExtensions());

function task(taskId: string | null, text: string): Node {
  const line = schema.node('paragraph', null, text ? [schema.text(text)] : []);
  return schema.node('taskItem', { taskId }, [line]);
}

function stateWith(...tasks: Node[]): EditorState {
  return EditorState.create({
    doc: schema.node('doc', null, [schema.node('taskList', null, tasks)]),
  });
}

/** Changes the document, then fixes the ids as the editor would. */
function edit(state: EditorState, change: (tr: Transaction) => Transaction) {
  const tr = change(state.tr);
  const ids = ['new-1', 'new-2'];
  const fix = fixBlockIds([tr], state, state.apply(tr), () => ids.shift() ?? 'too many');
  const found: [unknown, string][] = [];
  (fix?.doc ?? tr.doc).descendants((node) => {
    if (node.type.name === 'taskItem') found.push([node.attrs['taskId'], node.textContent]);
  });
  return { found, newTasks: fix ? readNewBlocks(fix) : [] };
}

const task1 = { type: 'taskItem', id: 'new-1', elements: null };

describe('block ids', () => {
  test('a task without an id gets one', () => {
    const { found, newTasks } = edit(stateWith(task(null, 'Pack')), (tr) => tr.insertText('!', 7));
    expect(found).toEqual([['new-1', 'Pack!']]);
    expect(newTasks).toEqual([{ ...task1, copyOf: null }]);
  });

  test('a copy pasted above gets a new id, and the original keeps its own', () => {
    const { found, newTasks } = edit(stateWith(task('t1', 'Pack')), (tr) =>
      tr.insert(1, task('t1', 'Pack')),
    );
    expect(found).toEqual([
      ['new-1', 'Pack'],
      ['t1', 'Pack'],
    ]);
    expect(newTasks).toEqual([{ ...task1, copyOf: 't1' }]);
  });

  test('a moved task keeps its id', () => {
    const pack = task('t1', 'Pack');
    const { found, newTasks } = edit(stateWith(pack, task('t2', 'Go')), (tr) =>
      tr.delete(1, 1 + pack.nodeSize).insert(tr.doc.content.size - 1, pack),
    );
    expect(found).toEqual([
      ['t2', 'Go'],
      ['t1', 'Pack'],
    ]);
    expect(newTasks).toEqual([]);
  });

  test('a cut task pasted twice gets its own id once', () => {
    const pack = task('t1', 'Pack');
    const { found } = edit(stateWith(pack, task('t2', 'Go')), (tr) =>
      tr.replace(1, 1 + pack.nodeSize, new Slice(Fragment.from([pack, pack]), 0, 0)),
    );
    expect(found.map(([id]) => id)).toEqual(['t1', 'new-1', 't2']);
  });

  test('typing in a task changes no ids', () => {
    const state = stateWith(task('t1', 'Pack'));
    const tr = state.tr.insertText('!', 7);
    expect(fixBlockIds([tr], state, state.apply(tr), () => 'unused')).toBeNull();
  });
});

describe('drawings', () => {
  const elements = [{ id: 'r' }];
  const drawing = (drawingId: string | null, copied: unknown = null) =>
    schema.node('drawing', { drawingId, copied });
  const withDrawings = (...drawings: Node[]) =>
    EditorState.create({ doc: schema.node('doc', null, drawings) });
  const fixAfter = (state: EditorState, tr: Transaction) => {
    const fix = fixBlockIds([tr], state, state.apply(tr), () => 'new');
    return { doc: fix?.doc.toJSON() as unknown, blocks: fix ? readNewBlocks(fix) : null };
  };

  test('one from another note comes with its elements and gets a new id', () => {
    const state = withDrawings(drawing('d1'));
    const { doc, blocks } = fixAfter(state, state.tr.insert(1, drawing('other', elements)));
    expect(blocks).toEqual([{ type: 'drawing', id: 'new', copyOf: 'other', elements }]);
    expect(doc).toEqual(withDrawings(drawing('d1'), drawing('new')).doc.toJSON());
  });

  test('one that is dragged to another place keeps its id', () => {
    const state = withDrawings(drawing('d1'), drawing('d2'));
    const tr = state.tr.delete(0, 1).insert(1, drawing('d1', elements));
    const { doc, blocks } = fixAfter(state, tr);
    expect(blocks).toEqual([]);
    expect(doc).toEqual(withDrawings(drawing('d2'), drawing('d1')).doc.toJSON());
  });
});
