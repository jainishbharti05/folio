import { groupByDue } from '../data/task-dates';
import styles from './DueCount.module.css';
import { useMyTasks } from './useTasks';
import { useViewer } from './useViewer';

/** How many tasks are due today or overdue. */
export function DueCount() {
  const viewer = useViewer();
  const count = useMyTasks().filter(({ done, due }) => {
    const group = groupByDue(due?.value ?? null, viewer);
    return !done && (group === 'Overdue' || group === 'Today');
  }).length;
  if (count === 0) return null;
  return (
    <span className={styles.count}>
      {count}
      <span className={styles.hidden}> due</span>
    </span>
  );
}
