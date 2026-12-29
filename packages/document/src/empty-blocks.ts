import * as Y from 'yjs';

/** These are nothing without something inside, so an empty one goes. */
const GOES_WHEN_EMPTY = new Set(['table', 'tableRow', 'bulletList', 'orderedList', 'taskList']);
/** These keep their place, and get an empty line. */
const NEEDS_A_LINE = new Set([
  'tableCell',
  'tableHeader',
  'listItem',
  'taskItem',
  'blockquote',
  'callout',
  'detailsContent',
]);

/**
 * Repairs blocks that ended up empty. Two people who each delete one of two rows leave a table
 * without rows, and the editor would refuse the whole note because of it. While a note is open,
 * the editor takes care of this itself, so it is only needed before opening one.
 */
export function repairEmptyBlocks(body: Y.XmlFragment): void {
  body.doc?.transact(() => {
    repairInside(body);
    if (body.length === 0) body.insert(0, [new Y.XmlElement('paragraph')]);
  });
}

function repairInside(parent: Y.XmlFragment): void {
  for (let index = parent.length - 1; index >= 0; index -= 1) {
    const block = parent.get(index);
    if (!(block instanceof Y.XmlElement)) continue;
    repairInside(block);
    if (block.length > 0) continue;
    if (GOES_WHEN_EMPTY.has(block.nodeName)) parent.delete(index);
    else if (NEEDS_A_LINE.has(block.nodeName)) block.insert(0, [new Y.XmlElement('paragraph')]);
  }
}
