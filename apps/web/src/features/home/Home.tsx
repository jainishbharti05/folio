import { useNotePages } from '../../data/access';
import { useCreateNote } from '../../data/useCreateNote';
import { useNow } from '../../data/useNow';
import { Button } from '../../design/Button';
import { ThemeToggle } from '../../design/ThemeToggle';
import { NoteCards } from '../../note-cards/NoteCards';
import { SyncStatus } from '../../sync/SyncStatus';
import { groupTasks } from '../../tasks/group-tasks';
import { TaskList } from '../../tasks/TaskList';
import { useMyTasks, useOpenTasks } from '../../tasks/useTasks';
import { useViewer } from '../../tasks/useViewer';
import styles from './Home.module.css';

const RECENT_COUNT = 8;

export function Home() {
  const pages = useNotePages();
  const now = useNow();
  const createNote = useCreateNote();
  const recent = pages.toSorted((a, b) => b.updatedAt - a.updatedAt).slice(0, RECENT_COUNT);
  const today = new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(now);

  return (
    <div className={styles.screen}>
      <header className={styles.header}>
        <h1>{today}</h1>
        <div className={styles.status}>
          <SyncStatus />
          <span className={styles.theme}>
            <ThemeToggle />
          </span>
        </div>
      </header>
      {recent.length === 0 ? (
        <div className={styles.empty}>
          <h2>Write your first note</h2>
          <p>It saves on this device as you type, with or without a connection.</p>
          <Button look="main" onPress={() => void createNote()}>
            New note
          </Button>
        </div>
      ) : (
        <>
          <TodaysTasks />
          <h2>Pick up where you left off</h2>
          <NoteCards pages={recent} />
        </>
      )}
    </div>
  );
}

/** Also what is overdue. Left out when there is nothing to do. */
function TodaysTasks() {
  const viewer = useViewer();
  const { tasks: open, actions } = useOpenTasks(useMyTasks());
  const due = groupTasks(open, viewer)
    .filter(({ name }) => name === 'Overdue' || name === 'Today')
    .flatMap(({ tasks }) => tasks);
  if (due.length === 0) return null;
  return (
    <section className={styles.tasks}>
      <h2 id="todays-tasks">Today&apos;s tasks</h2>
      <TaskList tasks={due} actions={actions} labelledBy="todays-tasks" />
    </section>
  );
}
