/** Where the cursor belongs after someone else changed the text around it. */
export function caretAfterChange(before: string, after: string, caret: number): number {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) {
    start += 1;
  }
  if (caret <= start) return caret;

  const fromEnd = before.length - caret;
  const unchangedAfterCaret = before.slice(caret) === after.slice(after.length - fromEnd);
  return unchangedAfterCaret ? after.length - fromEnd : Math.min(caret, after.length);
}
