import type * as Y from 'yjs';

/** Turns a Y.Text into `next` with one small edit, so two people can type in it at once. */
export function updateText(text: Y.Text, next: string): void {
  const current = text.toJSON();
  if (current === next) return;

  const shortest = Math.min(current.length, next.length);
  let start = 0;
  while (start < shortest && current[start] === next[start]) start += 1;
  let end = 0;
  while (
    end < shortest - start &&
    current[current.length - 1 - end] === next[next.length - 1 - end]
  ) {
    end += 1;
  }

  const apply = () => {
    text.delete(start, current.length - start - end);
    text.insert(start, next.slice(start, next.length - end));
  };
  if (text.doc) text.doc.transact(apply);
  else apply();
}
