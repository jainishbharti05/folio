import type { Editor } from '@tiptap/core';
import { NodeSelection, type EditorState } from '@tiptap/pm/state';
import { useEditorState } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import { Bold, Highlighter, Italic, Link, Underline } from 'lucide-react';
import styles from './SelectionMenu.module.css';
import { Tool } from './Tool';

const POSITION = { placement: 'top', offset: 8, flip: true, shift: { padding: 8 } } as const;

/** The most used tools next to selected text. The toolbar has the same ones and more. */
export function SelectionMenu({ editor, onLink }: { editor: Editor; onLink: () => void }) {
  const format = useEditorState({
    editor,
    selector: () => ({
      bold: editor.isActive('bold'),
      italic: editor.isActive('italic'),
      underline: editor.isActive('underline'),
      highlight: editor.isActive('highlight'),
      link: editor.isActive('link'),
    }),
  });
  const command = () => editor.chain().focus();

  return (
    <BubbleMenu
      editor={editor}
      shouldShow={hasSelectedText}
      options={POSITION}
      className={styles.menu}
      role="toolbar"
      aria-label="Selected text"
    >
      <Tool
        name="Bold"
        Icon={Bold}
        isOn={format.bold}
        onPress={() => command().toggleBold().run()}
      />
      <Tool
        name="Italic"
        Icon={Italic}
        isOn={format.italic}
        onPress={() => command().toggleItalic().run()}
      />
      <Tool
        name="Underline"
        Icon={Underline}
        isOn={format.underline}
        onPress={() => command().toggleUnderline().run()}
      />
      <Tool
        name="Highlight"
        Icon={Highlighter}
        isOn={format.highlight}
        onPress={() => command().toggleHighlight().run()}
      />
      <Tool name="Link" Icon={Link} isOn={format.link} onPress={onLink} />
    </BubbleMenu>
  );
}

function hasSelectedText({ editor, state }: { editor: Editor; state: EditorState }): boolean {
  const { selection, doc } = state;
  // A finger brings up the phone's own menu in the same place, and the toolbar is close by.
  if (window.matchMedia('(pointer: coarse)').matches) return false;
  return (
    editor.isFocused &&
    !(selection instanceof NodeSelection) &&
    !editor.isActive('codeBlock') &&
    doc.textBetween(selection.from, selection.to).trim() !== ''
  );
}
