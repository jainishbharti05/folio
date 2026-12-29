import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import {
  Baseline,
  Bold,
  ChevronDown,
  Code,
  Ellipsis,
  Highlighter,
  Italic,
  Link,
  List,
  ListOrdered,
  ListTodo,
  Plus,
  RemoveFormatting,
  Strikethrough,
  TextAlignCenter,
  TextAlignEnd,
  TextAlignStart,
  Underline,
} from 'lucide-react';
import type { ReactNode, RefObject } from 'react';
import { Button, Separator, Toolbar as AriaToolbar } from 'react-aria-components';
import { Menu, MenuItem } from '../../../design/Menu';
import { currentBlock } from './block-actions';
import { BlockActionItems } from './BlockActionItems';
import { BLOCK_KINDS, currentKind, findKind, TURN_INTO } from './blocks';
import { HighlightItems, TextColorItems } from './ColorItems';
import { KindItems } from './KindItems';
import { TableItems } from './TableItems';
import { MenuTool, PlainTool, Tool } from './Tool';
import styles from './Toolbar.module.css';
import { useKeyboardHeight } from './useKeyboardHeight';

interface ToolbarProps {
  editor: Editor;
  toolbarRef: RefObject<HTMLDivElement | null>;
  onLink: () => void;
  /** Controls for the note as a whole, after the ones for text. */
  children: ReactNode;
}

const INSERTED = new Set(['callout', 'toggle', 'code', 'table', 'image', 'drawing', 'divider']);
const INSERT = BLOCK_KINDS.filter(({ id }) => INSERTED.has(id));

/** Everything the toolbar shows as pressed. Reading it in one place avoids needless redraws. */
function readFormat({ editor }: { editor: Editor }) {
  return {
    kindId: currentKind(editor).id,
    bold: editor.isActive('bold'),
    italic: editor.isActive('italic'),
    underline: editor.isActive('underline'),
    strike: editor.isActive('strike'),
    code: editor.isActive('code'),
    link: editor.isActive('link'),
    bulletList: editor.isActive('bulletList'),
    orderedList: editor.isActive('orderedList'),
    taskList: editor.isActive('taskList'),
    align: readAlignment(editor),
    inCodeBlock: editor.isActive('codeBlock'),
    /** A cell holds text only, so there the first menu is for the table. */
    inTable: editor.isActive('table'),
  };
}

function readAlignment(editor: Editor): 'left' | 'center' | 'right' {
  if (editor.isActive({ textAlign: 'center' })) return 'center';
  if (editor.isActive({ textAlign: 'right' })) return 'right';
  return 'left';
}

const ALIGN_ICONS = { left: TextAlignStart, center: TextAlignCenter, right: TextAlignEnd };

export function Toolbar({ editor, toolbarRef, onLink, children }: ToolbarProps) {
  const format = useEditorState({ editor, selector: readFormat });
  const keyboardHeight = useKeyboardHeight();
  const kind = findKind(format.kindId);
  const command = () => editor.chain().focus();
  // Code blocks hold plain text only.
  const textDisabled = format.inCodeBlock;
  const AlignIcon = ALIGN_ICONS[format.align];

  return (
    <div
      ref={toolbarRef}
      className={styles.dock}
      data-above-keyboard={keyboardHeight > 0}
      style={{ bottom: keyboardHeight }}
      onKeyDown={(event) => event.key === 'Escape' && editor.commands.focus()}
    >
      <AriaToolbar aria-label="Formatting" className={styles.toolbar ?? ''}>
        <Menu
          label={format.inTable ? 'Table' : 'Turn into'}
          trigger={
            <Button
              className={styles.kind ?? ''}
              aria-label={`Block type: ${kind?.name ?? 'Text'}`}
            >
              <span>{kind?.name}</span>
              <ChevronDown size={14} aria-hidden />
            </Button>
          }
        >
          {format.inTable ? (
            <TableItems editor={editor} />
          ) : (
            <KindItems editor={editor} kinds={TURN_INTO} />
          )}
        </Menu>
        <Separator orientation="vertical" className={styles.line ?? ''} />
        <Tool
          name="Bold"
          Icon={Bold}
          isOn={format.bold}
          isDisabled={textDisabled}
          onPress={() => command().toggleBold().run()}
        />
        <Tool
          name="Italic"
          Icon={Italic}
          isOn={format.italic}
          isDisabled={textDisabled}
          onPress={() => command().toggleItalic().run()}
        />
        <Tool
          name="Underline"
          Icon={Underline}
          isOn={format.underline}
          isDisabled={textDisabled}
          onPress={() => command().toggleUnderline().run()}
        />
        <Tool
          name="Strikethrough"
          Icon={Strikethrough}
          isOn={format.strike}
          isDisabled={textDisabled}
          onPress={() => command().toggleStrike().run()}
        />
        <Menu
          label="Highlight"
          trigger={<MenuTool name="Highlight" Icon={Highlighter} isDisabled={textDisabled} />}
        >
          <HighlightItems editor={editor} />
        </Menu>
        <Menu
          label="Text colour"
          trigger={<MenuTool name="Text colour" Icon={Baseline} isDisabled={textDisabled} />}
        >
          <TextColorItems editor={editor} />
        </Menu>
        <Tool
          name="Link"
          Icon={Link}
          isOn={format.link}
          isDisabled={textDisabled}
          onPress={onLink}
        />
        <Tool
          name="Inline code"
          Icon={Code}
          isOn={format.code}
          isDisabled={textDisabled}
          onPress={() => command().toggleCode().run()}
        />
        <Separator orientation="vertical" className={styles.line ?? ''} />
        <Tool
          name="Bulleted list"
          Icon={List}
          isOn={format.bulletList}
          isDisabled={format.inTable}
          onPress={() => command().toggleBulletList().run()}
        />
        <Tool
          name="Numbered list"
          Icon={ListOrdered}
          isOn={format.orderedList}
          isDisabled={format.inTable}
          onPress={() => command().toggleOrderedList().run()}
        />
        <Tool
          name="Task"
          Icon={ListTodo}
          isOn={format.taskList}
          isDisabled={format.inTable}
          onPress={() => command().toggleTaskList().run()}
        />
        <Menu
          label="Alignment"
          trigger={<MenuTool name="Alignment" Icon={AlignIcon} isDisabled={textDisabled} />}
        >
          <MenuItem
            icon={<TextAlignStart size={18} />}
            current={format.align === 'left'}
            onAction={() => command().unsetTextAlign().run()}
          >
            Left
          </MenuItem>
          <MenuItem
            icon={<TextAlignCenter size={18} />}
            current={format.align === 'center'}
            onAction={() => command().setTextAlign('center').run()}
          >
            Centre
          </MenuItem>
          <MenuItem
            icon={<TextAlignEnd size={18} />}
            current={format.align === 'right'}
            onAction={() => command().setTextAlign('right').run()}
          >
            Right
          </MenuItem>
        </Menu>
        <PlainTool
          name="Clear formatting"
          Icon={RemoveFormatting}
          isDisabled={textDisabled}
          onPress={() => command().unsetAllMarks().unsetTextAlign().run()}
        />
        <Separator orientation="vertical" className={styles.line ?? ''} />
        <Menu
          label="Insert"
          trigger={<MenuTool name="Insert" Icon={Plus} isDisabled={format.inTable} />}
        >
          <KindItems editor={editor} kinds={INSERT} />
        </Menu>
        <Menu label="This block" trigger={<MenuTool name="This block" Icon={Ellipsis} />}>
          <BlockActionItems editor={editor} findBlock={() => currentBlock(editor.state)} />
        </Menu>
        {children}
      </AriaToolbar>
    </div>
  );
}
