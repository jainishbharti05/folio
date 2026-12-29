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
import { useTaskDialog } from './TaskDialogProvider';
import type { TaskActions } from './useTasks';

interface TaskListProps {
  tasks: readonly ListedTask[];
  actions: TaskActions;
  /** The id of the heading above the list. */
  labelledBy: string;
  /** Something to say before the text of a task, such as a time. */
  before?: (task: ListedTask) => ReactNode;
}

/**
 * Tasks from anywhere. One in a note says which note, and opens it at that place. One without a
 * note opens in a dialog.
 */
export function TaskList({ tasks, actions, labelledBy, before }: TaskListProps) {
  const pages = usePages();
  return (
    <ul className={styles.list} aria-labelledby={labelledBy}>
      {tasks.map((task) => {
        const page = pages.find(({ id }) => id === task.pageId);
        return (
          (page ?? !task.isInNote) && (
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
  /** Undefined for a task without a note. */
  page: Page | undefined;
  actions: TaskActions;
  before: ReactNode;
}

function TaskRow({ task, page, actions, before }: TaskRowProps) {
  const openTaskDialog = useTaskDialog();
  const name = task.text || 'Untitled task';
  return (
    <li className={styles.row} data-done={task.done || undefined}>
      {before && <span className={styles.before}>{before}</span>}
      <TaskCheckbox
        text={task.text}
        done={task.done}
        onChange={(done) => actions.setDone(task, done)}
      />
      {page ? (
        <Link
          to="/notes/$pageId"
          params={{ pageId: page.id }}
          search={{ task: task.id }}
          className={styles.link}
        >
          <span className={styles.text}>{name}</span>
          <span className={styles.note}>
            <Cover cover={page.cover} className={styles.cover} />
            <span className={styles.title}>{pageTitle(page)}</span>
            <UnsentMark pageId={page.id} />
          </span>
        </Link>
      ) : (
        <button
          type="button"
          className={styles.link}
          onClick={() => openTaskDialog({ type: 'edit', task })}
        >
          <span className={styles.text}>
            {name} <UnsentMark pageId={task.pageId} />
          </span>
        </button>
      )}
      <DueButton task={task} text={task.text} onChange={(change) => actions.setDue(task, change)} />
    </li>
  );
}
