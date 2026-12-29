import type { Due, DueEntry } from '@folio/document';
import { formatDue, type Viewer } from '../data/task-dates';
import { Button } from '../design/Button';
import styles from './DueConflict.module.css';

interface DueConflictProps {
  /** The date in use comes first. */
  entries: readonly DueEntry[];
  viewer: Viewer;
  onChoose: (due: Due) => void;
}

/** Shown until someone picks one of the dates that were set at the same time. */
export function DueConflict({ entries, viewer, onChoose }: DueConflictProps) {
  return (
    <section className={styles.conflict} aria-label="Two dates">
      <p>
        {entries.length === 2 ? 'Two' : entries.length} dates were set while offline. The first one
        is in use now.
      </p>
      <div className={styles.choices}>
        {entries.map(({ id, value }, index) => (
          <Button key={id} onPress={() => onChoose(value)}>
            {index === 0 ? 'Keep' : 'Use'} {formatDue(value, viewer)}
          </Button>
        ))}
      </div>
    </section>
  );
}
