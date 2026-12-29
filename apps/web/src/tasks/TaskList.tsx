import type { ListedTask, Page } from '@folio/sync-client';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { usePages } from '../data/NotesProvider';
import { pageTitle } from '../data/page-title';
import { Cover } from '../design/Cover';
import { UnsentMark } from '../sync/UnsentMark';
import { DueButton } from './DueButton';
import { TaskCheckbox } from './TaskCheckbox';
import styles from './TaskList.module.css';
import type { TaskActions } from './useTasks';

interface TaskListProps {
  tasks: readonly ListedTask[];
  actions: TaskActions;
  /** The id of the heading above the list. */
  labelledBy: string;
  /** Something to say before the text of a task, such as a time. */
  before?: (task: ListedTask) => ReactNode;
}

/** Tasks from several notes. Each one says where it is from and opens the note at that place. */
export function TaskList({ tasks, actions, labelledBy, before }: TaskListProps) {
  const pages = usePages();
  return (
    <ul className={styles.list} aria-labelledby={labelledBy}>
      {tasks.map((task) => {
        const page = pages.find(({ id }) => id === task.pageId);
        return (
          page && (
            <TaskRow
              key={`${task.pageId}/${task.id}`}
              task={task}
              page={page}
              actions={actions}
              before={before?.(task)}
            />
          )
        );
      })}
    </ul>
  );
}

interface TaskRowProps {
  task: ListedTask;
  page: Page;
  actions: TaskActions;
  before: ReactNode;
}

function TaskRow({ task, page, actions, before }: TaskRowProps) {
  return (
    <li className={styles.row} data-done={task.done || undefined}>
      {before && <span className={styles.before}>{before}</span>}
      <TaskCheckbox
        text={task.text}
        done={task.done}
        onChange={(done) => actions.setDone(task, done)}
      />
      <Link
        to="/notes/$pageId"
        params={{ pageId: page.id }}
        search={{ task: task.id }}
        className={styles.link}
      >
        <span className={styles.text}>{task.text || 'Untitled task'}</span>
        <span className={styles.note}>
          <Cover cover={page.cover} className={styles.cover} />
          <span className={styles.title}>{pageTitle(page)}</span>
          <UnsentMark pageId={page.id} />
        </span>
      </Link>
      <DueButton task={task} text={task.text} onChange={(change) => actions.setDue(task, change)} />
    </li>
  );
}
