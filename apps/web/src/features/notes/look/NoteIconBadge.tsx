import type { NoteIcon } from '@folio/document';
import { NOTE_ICON_DRAWINGS } from './note-icons';
import styles from './NoteIconBadge.module.css';

/** Sits on the edge of the cover. Decoration, like the cover. */
export function NoteIconBadge({ icon }: { icon: NoteIcon }) {
  const { Icon } = NOTE_ICON_DRAWINGS[icon];
  return (
    <div className={styles.badge} aria-hidden>
      <Icon size={34} strokeWidth={1.6} />
    </div>
  );
}
