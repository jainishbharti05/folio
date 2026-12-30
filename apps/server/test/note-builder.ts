import * as Y from 'yjs';

type Marks = Record<string, unknown>;

/** A block of a note, as the editor stores it. */
export function block(
  name: string,
  attributes: Record<string, unknown> = {},
  ...content: (Y.XmlElement | Y.XmlText)[]
): Y.XmlElement {
  const element = new Y.XmlElement(name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value as string);
  element.insert(0, content);
  return element;
}

export function words(...runs: (string | [text: string, marks: Marks])[]): Y.XmlText {
  const text = new Y.XmlText();
  text.applyDelta(
    runs.map((run) =>
      typeof run === 'string' ? { insert: run } : { insert: run[0], attributes: run[1] },
    ),
  );
  return text;
}

export const paragraph = (text: string) => block('paragraph', {}, words(text));
