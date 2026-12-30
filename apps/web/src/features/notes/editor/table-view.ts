import type { Editor, NodeViewRendererProps } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import type { NodeView, ViewMutationRecord } from '@tiptap/pm/view';

/**
 * A table with a button on its bottom and right edge. It is plain DOM, because React would put an
 * element of its own between the table and its rows.
 */
export class TableView implements NodeView {
  readonly dom = createBox('table');
  readonly contentDOM = document.createElement('tbody');
  readonly #editor: Editor;
  readonly #getPos: () => number | undefined;
  #table: Node;

  constructor({ editor, getPos, node }: NodeViewRendererProps) {
    this.#editor = editor;
    this.#getPos = getPos;
    this.#table = node;
    const scroll = createBox('table-scroll');
    const table = document.createElement('table');
    table.append(this.contentDOM);
    scroll.append(table);
    this.dom.append(scroll);
    if (!editor.isEditable) return;
    this.dom.append(
      createButton('Add a row', 'table-add-row', () => this.#addRow()),
      createButton('Add a column', 'table-add-column', () => this.#addColumn()),
    );
  }

  update(node: Node): boolean {
    if (node.type !== this.#table.type) return false;
    this.#table = node;
    return true;
  }

  stopEvent(event: Event): boolean {
    return event.target instanceof Element && event.target.closest('button') !== null;
  }

  ignoreMutation(mutation: ViewMutationRecord): boolean {
    return mutation.type !== 'selection' && !this.contentDOM.contains(mutation.target);
  }

  #addRow(): void {
    this.#goToEnd(this.#table.nodeSize - 1)
      .addRowAfter()
      .goToNextCell()
      .run();
  }

  #addColumn(): void {
    const firstRow = this.#table.firstChild;
    if (firstRow) this.#goToEnd(firstRow.nodeSize).addColumnAfter().goToNextCell().run();
  }

  /** Puts the cursor in the last cell before this place in the table. */
  #goToEnd(offset: number) {
    return this.#editor
      .chain()
      .focus()
      .command(({ tr }) => {
        const start = this.#getPos();
        if (start === undefined) return false;
        tr.setSelection(TextSelection.near(tr.doc.resolve(start + offset), -1));
        return true;
      });
  }
}

function createBox(className: string): HTMLElement {
  const element = document.createElement('div');
  element.className = className;
  return element;
}

function createButton(label: string, className: string, onClick: () => void): HTMLElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `table-add ${className}`;
  button.contentEditable = 'false';
  // With the keyboard, Tab in the last cell and the toolbar do the same.
  button.tabIndex = -1;
  button.ariaLabel = label;
  // Keeps the focus in the note, so a phone's keyboard doesn't close and open again.
  button.addEventListener('mousedown', (event) => event.preventDefault());
  button.addEventListener('click', onClick);
  return button;
}
