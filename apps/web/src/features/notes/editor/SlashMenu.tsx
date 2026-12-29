import type { Editor } from '@tiptap/core';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import type { SlashMenuState, SlashMenuStore } from './slash-menu';
import styles from './SlashMenu.module.css';

const LIST_ID = 'slash-menu';

interface SlashMenuProps {
  editor: Editor;
  store: SlashMenuStore;
}

export function SlashMenu({ editor, store }: SlashMenuProps) {
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const activeId = state?.kinds[state.activeIndex]?.id;

  // The cursor stays in the text, so the text field says which choice is active.
  useEffect(() => {
    if (!activeId) return;
    const text = editor.view.dom;
    text.setAttribute('aria-controls', LIST_ID);
    text.setAttribute('aria-activedescendant', optionId(activeId));
    return () => {
      text.removeAttribute('aria-controls');
      text.removeAttribute('aria-activedescendant');
    };
  }, [editor, activeId]);

  return state && createPortal(<Choices state={state} store={store} />, state.container);
}

function Choices({ state, store }: { state: SlashMenuState; store: SlashMenuStore }) {
  const active = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Not returned: newer browsers give a promise here, and React would call it to clean up.
    active.current?.scrollIntoView({ block: 'nearest' });
  }, [state.activeIndex]);

  if (state.kinds.length === 0) {
    return (
      <p role="status" className={`${styles.menu} ${styles.none}`}>
        No block called &quot;{state.query}&quot;
      </p>
    );
  }
  return (
    <div
      id={LIST_ID}
      role="listbox"
      aria-label="Insert a block"
      className={styles.menu}
      // The arrow keys work from the text. This lets a screen reader move to the list as well.
      tabIndex={0}
    >
      {state.kinds.map((kind, index) => (
        <div
          key={kind.id}
          id={optionId(kind.id)}
          ref={index === state.activeIndex ? active : undefined}
          role="option"
          aria-selected={index === state.activeIndex}
          className={styles.option}
          // Keeps the cursor in the text.
          onMouseDown={(event) => event.preventDefault()}
          onMouseMove={() => index !== state.activeIndex && store.activate(index)}
          onClick={() => state.choose(kind)}
        >
          <kind.Icon size={18} aria-hidden />
          <span>{kind.name}</span>
          {kind.typing && <kbd aria-hidden>{kind.typing}</kbd>}
        </div>
      ))}
    </div>
  );
}

function optionId(kindId: string): string {
  return `${LIST_ID}-${kindId}`;
}
