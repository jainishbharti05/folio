import { addElement, changeTask, createDue, getBody, setDue } from '@folio/document';
import { expect, test } from 'vitest';
import * as Y from 'yjs';
import { renderBody, type RenderImage } from '../src/blog/render-body';
import { block, paragraph, words } from './note-builder';

const noImage: RenderImage = () => null;

function render(...blocks: Y.XmlElement[]): string {
  const doc = new Y.Doc();
  getBody(doc).insert(0, blocks);
  return renderBody(doc, noImage);
}

test('text keeps its marks, and a line break', () => {
  const text = words(
    'Plain ',
    ['bold', { bold: {} }],
    ' ',
    ['both', { bold: {}, italic: {}, link: { href: 'https://example.com/?a=1&b=2' } }],
    [' marked', { highlight: { color: 'pink' }, textColor: { color: 'red' } }],
  );
  expect(render(block('paragraph', {}, text, block('hardBreak')))).toBe(
    '<p>Plain <strong>bold</strong> ' +
      '<a href="https://example.com/?a=1&amp;b=2" rel="noopener"><em><strong>both</strong></em></a>' +
      '<mark data-highlight="pink"><span data-text-color="red"> marked</span></mark><br></p>',
  );
});

test('text can never become markup', () => {
  const script = '<script>alert("1")</script>';
  const page = render(
    paragraph(script),
    block('codeBlock', { language: 'xml' }, words(script)),
    block('codeBlock', { language: '"><img src=x>' }, words(script)),
  );
  expect(page).not.toContain('<script');
  expect(page).not.toContain('<img');
  expect(page).toContain('&lt;script&gt;alert(&quot;1&quot;)&lt;/script&gt;');
});

test.each([
  'javascript:alert(1)',
  ' JavaScript:alert(1)',
  'java\nscript:alert(1)',
  'data:text/html,<script>alert(1)</script>',
  'vbscript:x',
  '/notes/3f1b',
  '//example.com',
  42,
])('the address %j is not a link', (href) => {
  expect(render(block('paragraph', {}, words(['Click', { link: { href } }])))).toBe('<p>Click</p>');
});

test('unknown blocks, marks and attribute values are left out', () => {
  expect(
    render(
      block('iframe', { src: 'https://example.com' }, words('gone')),
      block('constructor', {}, words('gone')),
      block('heading', { level: '9 onclick=x', textAlign: 'center;color:red' }, words('Title')),
      block('callout', { tone: 'x" onclick="y', icon: '../secret' }, paragraph('Note')),
      block('paragraph', {}, words(['x', { textColor: { color: 'url(x)' }, evil: { on: 1 } }])),
    ),
  ).toMatch(
    /^<h1>Title<\/h1><aside data-callout="" data-tone="green">.*Note.*<\/aside><p><span>x<\/span><\/p>$/,
  );
});

test('a task shows only its tick', () => {
  const doc = new Y.Doc();
  const task = block('taskItem', { taskId: 't1' }, paragraph('Call the clinic'));
  getBody(doc).insert(0, [block('taskList', {}, task)]);
  changeTask(doc, 't1', { done: true, assignee: 'user-ben' });
  setDue(
    doc,
    't1',
    createDue({ day: '2026-12-30', time: '09:00', zone: 'Asia/Kolkata' }),
    'user-asha',
    'd1',
  );
  const page = renderBody(doc, noImage);
  expect(page).toContain('aria-label="Done"');
  expect(page).toContain('Call the clinic');
  expect(page).not.toMatch(/user-|2026|09:00|Kolkata|t1/);
});

test('a drawing is one picture with a description', () => {
  const doc = new Y.Doc();
  getBody(doc).insert(0, [
    block('drawing', { drawingId: 'd1' }),
    block('drawing', { drawingId: 'empty' }),
  ]);
  addElement(doc, 'd1', {
    id: 'a',
    type: 'rect',
    box: { x: 100, y: 50, w: 200, h: 80 },
    points: [],
    style: { color: 'green', size: 'medium' },
    text: 'Phone <b>',
    z: 'a0',
  });
  const page = renderBody(doc, noImage);
  expect(page.match(/<figure/g)).toHaveLength(1);
  expect(page).toContain('viewBox="84 34 232 112"');
  expect(page).toContain('aria-label="Drawing with 1 rectangle. It says: Phone &lt;b&gt;."');
});

test('code in a known language gets its colours', () => {
  expect(render(block('codeBlock', { language: 'typescript' }, words('const a = 1;')))).toContain(
    '<span class="hljs-keyword">const</span>',
  );
});
