import bash from 'highlight.js/lib/languages/bash';
import css from 'highlight.js/lib/languages/css';
import go from 'highlight.js/lib/languages/go';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import markdown from 'highlight.js/lib/languages/markdown';
import plaintext from 'highlight.js/lib/languages/plaintext';
import python from 'highlight.js/lib/languages/python';
import rust from 'highlight.js/lib/languages/rust';
import sql from 'highlight.js/lib/languages/sql';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';
import { createLowlight } from 'lowlight';

/** Each language adds to what the editor has to load, so only common ones are here. */
export const highlighter = createLowlight({
  bash,
  css,
  go,
  java,
  javascript,
  json,
  markdown,
  // Without it, the highlighter guesses a language for plain text.
  plaintext,
  python,
  rust,
  sql,
  typescript,
  xml,
  yaml,
});

/** The id is what the note stores. */
export const CODE_LANGUAGES = [
  { id: 'plaintext', name: 'Plain text' },
  { id: 'bash', name: 'Bash' },
  { id: 'css', name: 'CSS' },
  { id: 'go', name: 'Go' },
  { id: 'xml', name: 'HTML' },
  { id: 'java', name: 'Java' },
  { id: 'javascript', name: 'JavaScript' },
  { id: 'json', name: 'JSON' },
  { id: 'markdown', name: 'Markdown' },
  { id: 'python', name: 'Python' },
  { id: 'rust', name: 'Rust' },
  { id: 'sql', name: 'SQL' },
  { id: 'typescript', name: 'TypeScript' },
  { id: 'yaml', name: 'YAML' },
] as const;
