import { CODE_LANGUAGES } from '@folio/document/content';
import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { useEffect, useState } from 'react';
import { Button } from 'react-aria-components';

type CopyState = 'Copy' | 'Copied' | "Couldn't copy";
const SHOW_RESULT_MS = 2_000;

export function CodeBlockView({ node, editor, updateAttributes }: NodeViewProps) {
  const stored = node.attrs['language'] as string | null;
  // Pasted or typed code can name a language that has no colours here.
  const known = CODE_LANGUAGES.some(({ id }) => id === stored);
  const [copyState, setCopyState] = useState<CopyState>('Copy');

  useEffect(() => {
    if (copyState === 'Copy') return;
    const timer = setTimeout(() => setCopyState('Copy'), SHOW_RESULT_MS);
    return () => clearTimeout(timer);
  }, [copyState]);

  const copy = () => {
    navigator.clipboard.writeText(node.textContent).then(
      () => setCopyState('Copied'),
      () => setCopyState("Couldn't copy"),
    );
  };

  return (
    <NodeViewWrapper className="code-block">
      <div className="code-block-tools" contentEditable={false}>
        <select
          aria-label="Language"
          value={stored ?? 'plaintext'}
          disabled={!editor.isEditable}
          onChange={(event) => updateAttributes({ language: event.target.value })}
        >
          {!known && stored && <option value={stored}>{stored}</option>}
          {CODE_LANGUAGES.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        <Button onPress={copy}>
          <span aria-live="polite">{copyState}</span>
        </Button>
      </div>
      <pre>
        <NodeViewContent<'code'> as="code" />
      </pre>
    </NodeViewWrapper>
  );
}
