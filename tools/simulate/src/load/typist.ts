import { changeTask, createTask, getBody, listTasks } from '@folio/document';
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
      const isTask = this.#random() < 0.2;
      const taskId = `task-${this.#random()}`;
      if (isTask) createTask(this.#doc, taskId, 'simulated');
      getBody(this.#doc).insert(0, [isTask ? inTaskList(paragraph, taskId) : paragraph]);
    });
    this.#text = text;
  }

  /** Any task on the page, also one of somebody else. */
  #toggleTask(): void {
    const tasks = listTasks(this.#doc);
    const task = tasks[Math.floor(this.#random() * tasks.length)];
    if (task) changeTask(this.#doc, task.id, { done: !task.done });
  }
}

function inTaskList(paragraph: Y.XmlElement, taskId: string): Y.XmlElement {
  const item = new Y.XmlElement('taskItem');
  item.setAttribute('taskId', taskId);
  item.insert(0, [paragraph]);
  const list = new Y.XmlElement('taskList');
  list.insert(0, [item]);
  return list;
}
