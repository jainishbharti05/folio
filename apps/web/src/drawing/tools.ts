import {
  Eraser,
  Hand,
  MousePointer2,
  MoveUpRight,
  Pencil,
  Square,
  Type,
  type LucideIcon,
} from 'lucide-react';

export type ToolId = 'select' | 'hand' | 'rect' | 'arrow' | 'path' | 'text' | 'erase';

interface ToolChoice {
  id: ToolId;
  name: string;
  /** The key that picks it, while the drawing has the focus. */
  key: string;
  Icon: LucideIcon;
}

export const TOOLS: readonly ToolChoice[] = [
  { id: 'select', name: 'Select', key: 'V', Icon: MousePointer2 },
  { id: 'hand', name: 'Move around', key: 'H', Icon: Hand },
  { id: 'rect', name: 'Rectangle', key: 'R', Icon: Square },
  { id: 'arrow', name: 'Arrow', key: 'A', Icon: MoveUpRight },
  { id: 'path', name: 'Pen', key: 'P', Icon: Pencil },
  { id: 'text', name: 'Text', key: 'T', Icon: Type },
  { id: 'erase', name: 'Eraser', key: 'E', Icon: Eraser },
];
