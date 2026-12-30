import { getTitle, updateText } from '@folio/document';
import type { OpenDocument } from '@folio/sync-client';
import { useLayoutEffect, useRef, useSyncExternalStore, type KeyboardEvent } from 'react';
import { caretAfterChange } from './caret';
import { readUndoKey, type History } from './history';
import styles from './TitleField.module.css';

interface TitleFieldProps {
  document: OpenDocument;
  history: History;
  /** Puts the cursor here when the note opens. */
  isNew: boolean;
  /** Enter and the down arrow go on to what is below. */
  onLeave: () => void;
  isSmall?: boolean;
}

export function TitleField({ document, history, isNew, onLeave, isSmall }: TitleFieldProps) {
  const text = getTitle(document.doc);
  const field = useRef<HTMLTextAreaElement>(null);
  const focusOnOpen = useRef(isNew && !document.isReadOnly);

  const value = useSyncExternalStore(
    (listener) => {
      text.observe(listener);
      return () => text.unobserve(listener);
    },
    () => text.toJSON(),
  );

  useLayoutEffect(() => {
    if (focusOnOpen.current) field.current?.focus();
  }, []);

  // Another tab's edit replaces the value, which would send the cursor to the end.
  const caret = useRef({ value, start: 0, end: 0 });
  useLayoutEffect(() => {
    const element = field.current;
    const before = caret.current;
    if (element?.matches(':focus') && before.value !== value) {
      element.setSelectionRange(
        caretAfterChange(before.value, value, before.start),
        caretAfterChange(before.value, value, before.end),
      );
    }
    caret.current = { ...before, value };
  }, [value]);

  const rememberCaret = (element: HTMLTextAreaElement) => {
    caret.current = {
      value: element.value,
      start: element.selectionStart,
      end: element.selectionEnd,
    };
  };

  const press = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // The browser's own undo would go one letter at a time, and forget all when others type here.
    const direction = readUndoKey(event);
    if (direction) {
      event.preventDefault();
      history[direction]();
      return;
    }
    const { selectionEnd, value: current } = event.currentTarget;
    const leaving =
      event.key === 'Enter' || (event.key === 'ArrowDown' && selectionEnd === current.length);
    // While composing, Enter confirms the word in languages such as Japanese and Hindi.
    if (!leaving || event.nativeEvent.isComposing) return;
    event.preventDefault();
    onLeave();
  };

  return (
    <h1 className={styles.title} data-value={value} data-small={isSmall}>
      <textarea
        ref={field}
        rows={1}
        value={value}
        readOnly={document.isReadOnly}
        placeholder="Untitled"
        aria-label="Title"
        onChange={(event) => {
          rememberCaret(event.currentTarget);
          const next = event.currentTarget.value.replace(/\s*\n\s*/g, ' ');
          history.write(() => updateText(text, next));
        }}
        onSelect={(event) => rememberCaret(event.currentTarget)}
        onKeyDown={press}
        onFocus={history.endStep}
        onBlur={history.endStep}
      />
    </h1>
  );
}
