import type { Other } from '@folio/sync-client';
import { MousePointer2 } from 'lucide-react';
import { personColor } from '../presence/person-color';
import { toScreen, type Camera } from './camera';
import styles from './Canvas.module.css';

interface OtherPointersProps {
  others: readonly Other[];
  drawingId: string;
  camera: Camera;
}

/** Where the others have their mouse, with their names. */
export function OtherPointers({ others, drawingId, camera }: OtherPointersProps) {
  return others.map(({ clientId, person, pointing: { drawing } }) => {
    if (drawing?.id !== drawingId || !drawing.at) return null;
    const { x, y } = toScreen(camera, drawing.at);
    return (
      <div
        key={clientId}
        className={styles.pointer}
        data-person={personColor(person.id)}
        style={{ translate: `${x}px ${y}px` }}
        aria-hidden
      >
        <MousePointer2 size={18} />
        <span>{person.name}</span>
      </div>
    );
  });
}
