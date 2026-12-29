import { expect, test } from 'vitest';
import * as Y from 'yjs';
import { getBody, repairEmptyBlocks } from '../src/index';

type Block = [name: string, ...children: Block[]];

function build([name, ...children]: Block): Y.XmlElement {
  const element = new Y.XmlElement(name);
  element.insert(0, children.map(build));
  return element;
}

function repaired(...blocks: Block[]): string {
  const doc = new Y.Doc();
  getBody(doc).insert(0, blocks.map(build));
  repairEmptyBlocks(getBody(doc));
  return getBody(doc).toJSON();
}

test('a table whose rows were all deleted by different people goes', () => {
  const asha = new Y.Doc();
  getBody(asha).insert(0, [
    build(['table', ['tableRow', ['tableCell', ['paragraph']]], ['tableRow', ['tableCell']]]),
    build(['paragraph']),
  ]);
  const ben = new Y.Doc();
  Y.applyUpdate(ben, Y.encodeStateAsUpdate(asha));
  (getBody(asha).get(0) as Y.XmlElement).delete(0);
  (getBody(ben).get(0) as Y.XmlElement).delete(1);
  Y.applyUpdate(asha, Y.encodeStateAsUpdate(ben));
  expect(getBody(asha).toJSON()).toBe('<table></table><paragraph></paragraph>');

  repairEmptyBlocks(getBody(asha));
  expect(getBody(asha).toJSON()).toBe('<paragraph></paragraph>');
});

test('empty rows and lists go, and what they were in goes with them', () => {
  expect(repaired(['table', ['tableRow']], ['paragraph'])).toBe('<paragraph></paragraph>');
  expect(repaired(['callout', ['bulletList']])).toBe('<callout><paragraph></paragraph></callout>');
});

test('an empty cell keeps its place, and an empty note gets a line', () => {
  expect(repaired(['table', ['tableRow', ['tableCell']]])).toBe(
    '<table><tablerow><tablecell><paragraph></paragraph></tablecell></tablerow></table>',
  );
  expect(repaired(['taskList'])).toBe('<paragraph></paragraph>');
});

test('a note in order is left alone', () => {
  const doc = new Y.Doc();
  getBody(doc).insert(0, [build(['bulletList', ['listItem', ['paragraph']]])]);
  let updates = 0;
  doc.on('update', () => (updates += 1));
  repairEmptyBlocks(getBody(doc));
  expect(updates).toBe(0);
});
