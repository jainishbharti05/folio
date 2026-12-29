import { shift } from '@floating-ui/dom';
import { Extension } from '@tiptap/core';
import { Suggestion } from '@tiptap/suggestion';
import { applyKind, searchKinds, type BlockKind } from './blocks';

export interface SlashMenuState {
  kinds: BlockKind[];
  activeIndex: number;
  query: string;
  /** Where the menu is drawn. The suggestion plugin keeps it next to the cursor. */
  container: HTMLElement;
  choose: (kind: BlockKind) => void;
}

/** Holds what the menu shows. The editor writes it and a React component reads it. */
export class SlashMenuStore {
  #state: SlashMenuState | null = null;
  readonly #listeners = new Set<() => void>();

  readonly getState = (): SlashMenuState | null => this.#state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  set(state: SlashMenuState | null): void {
    this.#state = state;
    for (const listener of this.#listeners) listener();
  }

  activate(index: number): void {
    if (this.#state) this.set({ ...this.#state, activeIndex: index });
  }

  /** True if the key was for the menu. */
  handleKey(key: string): boolean {
    const state = this.#state;
    if (!state || state.kinds.length === 0) return false;
    const { kinds, activeIndex } = state;
    if (key === 'ArrowDown') this.activate((activeIndex + 1) % kinds.length);
    else if (key === 'ArrowUp') this.activate((activeIndex - 1 + kinds.length) % kinds.length);
    else if (key === 'Enter' || key === 'Tab') {
      const kind = kinds[activeIndex];
      if (kind) state.choose(kind);
    } else return false;
    return true;
  }
}

export const SlashMenuExtension = Extension.create<{ store: SlashMenuStore }>({
  name: 'slashMenu',

  addProseMirrorPlugins() {
    const { store } = this.options;
    return [
      Suggestion<BlockKind, BlockKind>({
        editor: this.editor,
        char: '/',
        // On a phone the menu is most of the width, so it can't always start at the cursor.
        floatingUi: { middleware: [shift({ padding: 8 })] },
        items: ({ query }) => searchKinds(query),
        // Places that hold text only.
        allow: ({ editor }) =>
          !['codeBlock', 'detailsSummary', 'table'].some((name) => editor.isActive(name)),
        command: ({ editor, range, props: kind }) => {
          applyKind(kind, editor, editor.chain().focus().deleteRange(range));
        },
        render: () => {
          let unmount: (() => void) | undefined;
          return {
            onStart: ({ items, query, command, mount }) => {
              const container = document.createElement('div');
              unmount = mount(container);
              store.set({ kinds: items, activeIndex: 0, query, container, choose: command });
            },
            onUpdate: ({ items, query, command }) => {
              const state = store.getState();
              if (!state) return;
              const activeIndex = query === state.query ? state.activeIndex : 0;
              store.set({ ...state, kinds: items, query, choose: command, activeIndex });
            },
            onKeyDown: ({ event }) => store.handleKey(event.key),
            onExit: () => {
              unmount?.();
              store.set(null);
            },
          };
        },
      }),
    ];
  },
});
