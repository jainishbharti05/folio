import { DEFAULT_STYLE, type Box, type DrawingElement, type ElementStyle } from '@folio/document';
import { START, type Camera } from './camera';
import type { ToolId } from './tools';

/** What this person is doing in a drawing. None of it is stored. */
export interface EditorState {
  tool: ToolId;
  camera: Camera;
  selection: ReadonlySet<string>;
  /** For what is drawn next. */
  style: ElementStyle;
  /** Elements as they look during a gesture. They are stored when it ends. */
  live: ReadonlyMap<string, DrawingElement>;
  /** Under the eraser. They go when it lifts. */
  erasing: ReadonlySet<string>;
  /** The area being selected. */
  area: Box | null;
  /** The element whose text is being written. */
  writing: string | null;
}

export const NOTHING: ReadonlySet<string> = new Set();
const NO_ELEMENTS: ReadonlyMap<string, DrawingElement> = new Map();

/** What a gesture shows and leaves behind when it is over. */
export const AT_REST = { live: NO_ELEMENTS, erasing: NOTHING, area: null } as const;

export const FIRST_STATE: EditorState = {
  tool: 'select',
  camera: START,
  selection: NOTHING,
  style: DEFAULT_STYLE,
  writing: null,
  ...AT_REST,
};
