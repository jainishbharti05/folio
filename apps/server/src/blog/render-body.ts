import { getBody, listElements, readTask } from '@folio/document';
import { highlighter } from '@folio/document/code-colors';
import {
  CALLOUT_ICONS,
  CALLOUT_TONES,
  DRAWING_ID,
  HIGHLIGHT_COLORS,
  TEXT_COLORS,
  type ImageAttributes,
} from '@folio/document/content';
import * as Y from 'yjs';
import { html, join, text, type Html } from './html';
import { renderIcon } from './icons';
import { renderDrawing } from './render-drawing';

/** Null leaves the image out. */
export type RenderImage = (image: ImageAttributes) => Html | null;

interface Context {
  doc: Y.Doc;
  renderImage: RenderImage;
}

/**
 * The body of a note as HTML. Only blocks and marks that are listed here get through, and every
 * attribute is one of a few known values or a checked address. So nothing that someone manages to
 * put into a document can run in a reader's browser.
 */
export function renderBody(doc: Y.Doc, renderImage: RenderImage): Html {
  return renderChildren(getBody(doc), { doc, renderImage });
}

type RenderBlock = (block: Y.XmlElement, context: Context) => Html;

const wrapIn =
  (tag: string, attributes?: Record<string, string>): RenderBlock =>
  (block, context) =>
    html(tag, attributes, renderChildren(block, context));

const BLOCKS: Readonly<Record<string, RenderBlock>> = {
  paragraph: (block, context) => html('p', alignment(block), renderChildren(block, context)),
  heading: (block, context) => {
    const level = oneOf([1, 2, 3], attribute(block, 'level')) ?? 1;
    return html(`h${level}`, alignment(block), renderChildren(block, context));
  },
  bulletList: wrapIn('ul'),
  orderedList: (block, context) => {
    const start = Number(attribute(block, 'start'));
    const from = Number.isSafeInteger(start) && start > 1 ? start : null;
    return html('ol', { start: from }, renderChildren(block, context));
  },
  listItem: wrapIn('li'),
  taskList: wrapIn('ul', { 'data-type': 'taskList' }),
  taskItem: renderTask,
  blockquote: wrapIn('blockquote'),
  horizontalRule: () => html('hr'),
  hardBreak: () => html('br'),
  codeBlock: renderCode,
  callout: renderCallout,
  details: wrapIn('details', { 'data-type': 'details' }),
  detailsSummary: wrapIn('summary'),
  detailsContent: wrapIn('div', { 'data-type': 'detailsContent' }),
  table: (block, context) =>
    html(
      'div',
      { class: 'table' },
      // A table that scrolls has to be reachable with the keyboard.
      html(
        'div',
        { class: 'table-scroll', tabindex: 0, role: 'region', 'aria-label': 'Table' },
        html('table', {}, html('tbody', {}, renderChildren(block, context))),
      ),
    ),
  tableRow: wrapIn('tr'),
  tableHeader: renderCell('th'),
  tableCell: renderCell('td'),
  drawing: (block, { doc }) => {
    const id = attribute(block, DRAWING_ID);
    const drawing = typeof id === 'string' ? renderDrawing(listElements(doc, id)) : null;
    return drawing ?? join([]);
  },
  image: (block, { renderImage }) => renderImage(readImage(block)) ?? join([]),
};

function renderChildren(parent: Y.XmlFragment, context: Context): Html {
  return join(
    parent.toArray().map((node) => {
      if (node instanceof Y.XmlText) return renderText(node);
      if (!(node instanceof Y.XmlElement)) return join([]);
      const render = Object.hasOwn(BLOCKS, node.nodeName) ? BLOCKS[node.nodeName] : undefined;
      return render ? render(node, context) : join([]);
    }),
  );
}

/** Only whether it is done. Who does it, and when, stays in the note. */
function renderTask(block: Y.XmlElement, context: Context): Html {
  const id = attribute(block, 'taskId');
  const isDone = typeof id === 'string' && readTask(context.doc, id).done;
  return html(
    'li',
    { class: 'post-task', 'data-done': isDone },
    isDone ? renderIcon('square-check', 20, 'Done') : renderIcon('square', 20, 'Not done'),
    html('div', {}, renderChildren(block, context)),
  );
}

function renderCallout(block: Y.XmlElement, context: Context): Html {
  const icon = oneOf(CALLOUT_ICONS, attribute(block, 'icon')) ?? 'lightbulb';
  const tone = oneOf(CALLOUT_TONES, attribute(block, 'tone')) ?? 'green';
  return html(
    'aside',
    { 'data-callout': '', 'data-tone': tone },
    html('span', { class: 'callout-icon' }, renderIcon(icon, 20)),
    html('div', { class: 'callout-text' }, html('div', {}, renderChildren(block, context))),
  );
}

function renderCell(tag: 'td' | 'th'): RenderBlock {
  const span = (value: unknown) => {
    const count = Number(value);
    return Number.isSafeInteger(count) && count > 1 && count <= 100 ? count : null;
  };
  return (block, context) =>
    html(
      tag,
      {
        colspan: span(attribute(block, 'colspan')),
        rowspan: span(attribute(block, 'rowspan')),
      },
      renderChildren(block, context),
    );
}

type CodeNode = ReturnType<typeof highlighter.highlight>['children'][number];

function renderCode(block: Y.XmlElement): Html {
  const code = block
    .toArray()
    .map((node) =>
      node instanceof Y.XmlText
        ? readRuns(node)
            .map((run) => run.text)
            .join('')
        : '',
    )
    .join('');
  const language = attribute(block, 'language');
  const isKnown = typeof language === 'string' && highlighter.registered(language);
  const content = isKnown
    ? highlighter.highlight(language, code).children.map(renderCodeNode)
    : [text(code)];
  return html(
    'div',
    { class: 'code-block' },
    html('pre', { tabindex: 0 }, html('code', {}, ...content)),
  );
}

function renderCodeNode(node: CodeNode): Html {
  if (node.type === 'text') return text(node.value);
  if (node.type !== 'element') return join([]);
  const { className } = node.properties;
  const names = Array.isArray(className) ? className.join(' ') : '';
  return html('span', { class: names }, ...node.children.map(renderCodeNode));
}

type RenderMark = (content: Html, attributes: Readonly<Record<string, unknown>>) => Html;

/** From the inside out, so a link is never cut into pieces by what is bold in it. */
const MARKS: readonly (readonly [name: string, render: RenderMark])[] = [
  ['code', (content) => html('code', {}, content)],
  ['bold', (content) => html('strong', {}, content)],
  ['italic', (content) => html('em', {}, content)],
  ['underline', (content) => html('u', {}, content)],
  ['strike', (content) => html('s', {}, content)],
  [
    'textColor',
    (content, { color }) => html('span', { 'data-text-color': oneOf(TEXT_COLORS, color) }, content),
  ],
  [
    'highlight',
    (content, { color }) =>
      html('mark', { 'data-highlight': oneOf(HIGHLIGHT_COLORS, color) ?? 'yellow' }, content),
  ],
  [
    'link',
    (content, { href }) => {
      const address = safeAddress(href);
      return address ? html('a', { href: address, rel: 'noopener' }, content) : content;
    },
  ],
];

function renderText(node: Y.XmlText): Html {
  return join(
    readRuns(node).map(({ text: words, marks }) =>
      MARKS.reduce((content, [name, render]) => {
        const mark = marks[name];
        return mark ? render(content, isRecord(mark) ? mark : {}) : content;
      }, text(words)),
    ),
  );
}

interface Run {
  text: string;
  marks: Readonly<Record<string, unknown>>;
}

function readRuns(node: Y.XmlText): Run[] {
  const runs = node.toDelta() as { insert: unknown; attributes?: Record<string, unknown> }[];
  return runs.flatMap(({ insert, attributes }) =>
    typeof insert === 'string' ? [{ text: insert, marks: attributes ?? {} }] : [],
  );
}

const SAFE_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'tel:']);

/** Addresses inside the app are left out too, because readers can't open them. */
function safeAddress(address: unknown): string | null {
  if (typeof address !== 'string' || !URL.canParse(address)) return null;
  const url = new URL(address);
  return SAFE_PROTOCOLS.has(url.protocol) ? url.href : null;
}

export function readImage(block: Y.XmlElement): ImageAttributes {
  const words = (name: string) => {
    const value = attribute(block, name);
    return typeof value === 'string' ? value : '';
  };
  const pixels = (name: string) => Math.max(1, Math.round(Number(attribute(block, name))) || 1);
  const size = Number(attribute(block, 'size') ?? 100);
  return {
    imageId: words('imageId') || null,
    width: pixels('width'),
    height: pixels('height'),
    size: size >= 1 && size <= 100 ? size : 100,
    alt: words('alt'),
    caption: words('caption'),
    addedBy: '',
    copiedFrom: null,
  };
}

function alignment(block: Y.XmlElement): Record<string, string> {
  const align = oneOf(['center', 'right'], attribute(block, 'textAlign'));
  return align ? { style: `text-align: ${align}` } : {};
}

/** Yjs types attributes as text, but the editor also stores numbers. */
function attribute(block: Y.XmlElement, name: string): unknown {
  return block.getAttribute(name);
}

function oneOf<Choice>(choices: readonly Choice[], value: unknown): Choice | null {
  return choices.find((choice) => choice === value) ?? null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
