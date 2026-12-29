import { getBody } from '@folio/document';
import * as Y from 'yjs';

const PARAGRAPH_LENGTH = 200;
const LETTERS = 'etaoinshrdlucmfwypvbgk';

/** Types like a person: letters, some typing mistakes, some bold, tasks now and then. */
export class Typist {
  readonly #doc: Y.Doc;
  readonly #random: () => number;
  #text: Y.XmlText | null = null;

  constructor(doc: Y.Doc, random: () => number) {
    this.#doc = doc;
    this.#random = random;
  }

  typeOnce(): void {
    const text = this.#text;
    if (!text || text.length >= PARAGRAPH_LENGTH) {
      this.startBlock();
      return;
    }
    const chance = this.#random();
    if (chance < 0.06 && text.length > 0) text.delete(text.length - 1, 1);
    else if (chance < 0.09 && text.length > 5) text.format(text.length - 5, 5, { bold: {} });
    else if (chance < 0.11) this.#toggleTask();
    else this.typeLetter(text);
  }

  typeLetter(text = this.#text): void {
    if (!text) return;
    const letter = LETTERS[Math.floor(this.#random() * LETTERS.length)] ?? 'e';
    text.insert(text.length, this.#random() < 0.18 ? ' ' : letter);
  }

  /** Every new block goes to the top, where all the others start theirs too. */
  startBlock(): void {
    const text = new Y.XmlText();
    const paragraph = new Y.XmlElement('paragraph');
    this.#doc.transact(() => {
      paragraph.insert(0, [text]);
      getBody(this.#doc).insert(0, [this.#random() < 0.2 ? inTaskList(paragraph) : paragraph]);
    });
    this.#text = text;
  }

  /** Any task on the page, also one of somebody else. */
  #toggleTask(): void {
    const lists = getBody(this.#doc)
      .toArray()
      .filter((node) => node instanceof Y.XmlElement && node.nodeName === 'taskList');
    const list = lists[Math.floor(this.#random() * lists.length)] as Y.XmlElement | undefined;
    const item = list?.get(0) as Y.XmlElement<{ checked: boolean }> | undefined;
    item?.setAttribute('checked', !item.getAttribute('checked'));
  }
}

function inTaskList(paragraph: Y.XmlElement): Y.XmlElement {
  const item = new Y.XmlElement<{ checked: boolean }>('taskItem');
  item.setAttribute('checked', false);
  item.insert(0, [paragraph]);
  const list = new Y.XmlElement('taskList');
  list.insert(0, [item as Y.XmlElement]);
  return list;
}
