import {
  HIGHLIGHT_COLORS,
  TEXT_COLORS,
  type HighlightColor,
  type TextColor,
} from '@folio/document/content';
import type { Editor } from '@tiptap/core';
import { Ban } from 'lucide-react';
import { MenuItem } from '../../../design/Menu';
import styles from './ColorItems.module.css';

interface ColorItemsProps {
  editor: Editor;
  /** Runs before the colour is set, for example to select a whole block. */
  before?: () => void;
}

const HIGHLIGHT_NAMES: Record<HighlightColor, string> = {
  yellow: 'Yellow',
  green: 'Green',
  pink: 'Pink',
  orange: 'Orange',
  violet: 'Violet',
};

const TEXT_NAMES: Record<TextColor, string> = {
  red: 'Red',
  orange: 'Orange',
  gold: 'Gold',
  green: 'Green',
  pink: 'Pink',
  violet: 'Violet',
};

export function HighlightItems({ editor, before }: ColorItemsProps) {
  return (
    <>
      {HIGHLIGHT_COLORS.map((color) => (
        <MenuItem
          key={color}
          icon={
            <span
              className={styles.highlight}
              style={{ background: `var(--highlight-${color})` }}
            />
          }
          current={editor.isActive('highlight', { color })}
          onAction={() => {
            before?.();
            editor.chain().focus().setHighlight(color).run();
          }}
        >
          {HIGHLIGHT_NAMES[color]}
        </MenuItem>
      ))}
      <MenuItem
        icon={<Ban size={18} />}
        onAction={() => {
          before?.();
          editor.chain().focus().unsetHighlight().run();
        }}
      >
        No highlight
      </MenuItem>
    </>
  );
}

export function TextColorItems({ editor, before }: ColorItemsProps) {
  return (
    <>
      {TEXT_COLORS.map((color) => (
        <MenuItem
          key={color}
          icon={
            <span className={styles.letter} style={{ color: `var(--text-${color})` }} aria-hidden>
              A
            </span>
          }
          current={editor.isActive('textColor', { color })}
          onAction={() => {
            before?.();
            editor.chain().focus().setTextColor(color).run();
          }}
        >
          {TEXT_NAMES[color]}
        </MenuItem>
      ))}
      <MenuItem
        icon={<Ban size={18} />}
        onAction={() => {
          before?.();
          editor.chain().focus().unsetTextColor().run();
        }}
      >
        No colour
      </MenuItem>
    </>
  );
}
