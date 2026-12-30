import {
  DRAWING_COLORS,
  DRAWING_SIZES,
  type DrawingColor,
  type DrawingSize,
} from '@folio/document';
import {
  BringToFront,
  CopyPlus,
  Maximize,
  Minus,
  Plus,
  Redo2,
  SendToBack,
  Trash2,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { useSyncExternalStore, type RefObject } from 'react';
import { Button, Separator, ToggleButton, Toolbar } from 'react-aria-components';
import { Menu, MenuItem, MenuSection } from '../design/Menu';
import styles from './DrawingTools.module.css';
import type { DrawingEditor } from './drawing-editor';
import { TOOLS } from './tools';
import { useEditorState, useStoredElements } from './useDrawingEditor';

const COLOR_NAMES: Record<DrawingColor, string> = {
  ink: 'Ink',
  red: 'Red',
  orange: 'Orange',
  gold: 'Gold',
  green: 'Green',
  pink: 'Pink',
  violet: 'Violet',
};
const SIZE_NAMES: Record<DrawingSize, string> = {
  small: 'Thin',
  medium: 'Medium',
  large: 'Thick',
};

interface DrawingToolsProps {
  editor: DrawingEditor;
  /** Gets the focus back after a click on a tool, so its keys work at once. */
  canvas: RefObject<HTMLElement | null>;
}

export function DrawingTools({ editor, canvas }: DrawingToolsProps) {
  const { tool, selection } = useEditorState(editor);
  const use = (action: () => void) => () => {
    action();
    canvas.current?.focus({ preventScroll: true });
  };
  return (
    <div className={styles.bottom}>
      {selection.size > 0 && (
        <Toolbar aria-label="Selected" className={styles.bar ?? ''}>
          <ToolButton name="Duplicate" Icon={CopyPlus} onPress={use(() => editor.duplicate())} />
          <ToolButton
            name="Bring to front"
            Icon={BringToFront}
            onPress={use(() => editor.bringToFront())}
          />
          <ToolButton
            name="Send to back"
            Icon={SendToBack}
            onPress={use(() => editor.sendToBack())}
          />
          <ToolButton name="Delete" Icon={Trash2} onPress={use(() => editor.remove())} />
        </Toolbar>
      )}
      <Toolbar aria-label="Drawing tools" className={styles.bar ?? ''}>
        {TOOLS.map(({ id, name, key, Icon }) => (
          <ToggleButton
            key={id}
            aria-label={name}
            aria-keyshortcuts={key}
            isSelected={tool === id}
            onChange={use(() => editor.pickTool(id))}
            className={styles.tool ?? ''}
            data-tool={id}
          >
            <Icon size={18} aria-hidden />
          </ToggleButton>
        ))}
        <Separator orientation="vertical" className={styles.line ?? ''} />
        <LookMenu editor={editor} canvas={canvas} />
      </Toolbar>
    </div>
  );
}

/** Colour and thickness, of what is selected or of what comes next. */
function LookMenu({ editor, canvas }: Pick<DrawingToolsProps, 'editor' | 'canvas'>) {
  useEditorState(editor);
  useStoredElements(editor);
  const { color, size } = editor.currentStyle();
  return (
    <Menu
      label="Colour and thickness"
      focusAfterChoice={canvas}
      trigger={
        <Button
          className={styles.tool ?? ''}
          aria-label={`Colour and thickness: ${COLOR_NAMES[color]}, ${SIZE_NAMES[size]}`}
        >
          <span className={styles.look} data-color={color} data-size={size} />
        </Button>
      }
    >
      <MenuSection title="Colour">
        {DRAWING_COLORS.map((choice) => (
          <MenuItem
            key={choice}
            icon={<span className={styles.look} data-color={choice} data-size="large" />}
            current={choice === color}
            onAction={() => editor.changeStyle({ color: choice })}
          >
            {COLOR_NAMES[choice]}
          </MenuItem>
        ))}
      </MenuSection>
      <MenuSection title="Thickness">
        {DRAWING_SIZES.map((choice) => (
          <MenuItem
            key={choice}
            icon={<span className={styles.look} data-color={color} data-size={choice} />}
            current={choice === size}
            onAction={() => editor.changeStyle({ size: choice })}
          >
            {SIZE_NAMES[choice]}
          </MenuItem>
        ))}
      </MenuSection>
    </Menu>
  );
}

export function ZoomTools({ editor, canvas }: DrawingToolsProps) {
  const { camera } = useEditorState(editor);
  const { subscribe } = editor.drawing;
  const canUndo = useSyncExternalStore(subscribe, editor.drawing.canUndo);
  const canRedo = useSyncExternalStore(subscribe, editor.drawing.canRedo);
  const use = (action: () => void) => () => {
    action();
    canvas.current?.focus({ preventScroll: true });
  };
  const percent = `${Math.round(camera.zoom * 100)}%`;
  return (
    <div className={styles.side}>
      <Toolbar
        aria-label={editor.isReadOnly ? 'Zoom' : 'Undo and zoom'}
        orientation="vertical"
        className={`${styles.bar} ${styles.column}`}
      >
        {!editor.isReadOnly && (
          <>
            <ToolButton
              name="Undo"
              Icon={Undo2}
              isDisabled={!canUndo}
              onPress={use(() => editor.undo())}
            />
            <ToolButton
              name="Redo"
              Icon={Redo2}
              isDisabled={!canRedo}
              onPress={use(() => editor.redo())}
            />
            <Separator elementType="div" className={styles.rule ?? ''} />
          </>
        )}
        <ToolButton name="Zoom in" Icon={Plus} onPress={use(() => editor.zoomIn())} />
        <Button
          className={`${styles.tool} ${styles.percent}`}
          aria-label={`Zoom: ${percent}. Back to 100%`}
          onPress={use(() => editor.resetZoom())}
        >
          {percent}
        </Button>
        <ToolButton name="Zoom out" Icon={Minus} onPress={use(() => editor.zoomOut())} />
        <ToolButton
          name="Show the whole drawing"
          Icon={Maximize}
          onPress={use(() => editor.showAll())}
        />
      </Toolbar>
    </div>
  );
}

interface ToolButtonProps {
  name: string;
  Icon: LucideIcon;
  onPress: () => void;
  isDisabled?: boolean;
}

function ToolButton({ name, Icon, onPress, isDisabled = false }: ToolButtonProps) {
  return (
    <Button
      aria-label={name}
      isDisabled={isDisabled}
      onPress={onPress}
      className={styles.tool ?? ''}
    >
      <Icon size={18} aria-hidden />
    </Button>
  );
}
