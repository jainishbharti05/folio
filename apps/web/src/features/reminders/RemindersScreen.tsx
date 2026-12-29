import type { ListedTask } from '@folio/sync-client';
import { ReachHint } from '../../push/ReachHint';
import { SyncStatus } from '../../sync/SyncStatus';
import { TaskList } from '../../tasks/TaskList';
import { useOpenTasks } from '../../tasks/useTasks';
import { useViewer } from '../../tasks/useViewer';
import { DeviceList } from './DeviceList';
import { groupReminders, type Reminder } from './group-reminders';
import styles from './RemindersScreen.module.css';

export function RemindersScreen() {
  const viewer = useViewer();
  const { tasks, actions } = useOpenTasks();
  const { days, past } = groupReminders(tasks, viewer);

  const list = (reminders: readonly Reminder[], headingId: string) => {
    const times = new Map(reminders.map(({ task, time }) => [task, time]));
    return (
      <TaskList
        tasks={reminders.map(({ task }) => task)}
        actions={actions}
        labelledBy={headingId}
        before={(task: ListedTask) => times.get(task)}
      />
    );
  };

  return (
    <div className={styles.screen}>
      <header className={styles.header}>
        <h1>Reminders</h1>
        <div className={styles.status}>
          <SyncStatus />
        </div>
      </header>
      {days.length === 0 && past.length === 0 && (
        <p className={styles.empty}>No reminders. Set one on any task with a date.</p>
      )}
      {days.map(({ name, reminders }, index) => (
        <section key={name}>
          <h2 id={`day-${index}`}>{name}</h2>
          {list(reminders, `day-${index}`)}
        </section>
      ))}
      {past.length > 0 && (
        <section>
          <h2 id="past">Last 7 days, still open</h2>
          {list(past, 'past')}
        </section>
      )}
      <section className={styles.devices}>
        <h2 id="devices">Devices that get reminders</h2>
        <DeviceList labelledBy="devices" />
        <ReachHint />
      </section>
    </div>
  );
}
