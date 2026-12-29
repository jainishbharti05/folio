import { Tab, TabList, TabPanel, Tabs } from 'react-aria-components';
import { useNavigate } from '@tanstack/react-router';
import { useEffect } from 'react';
import { NewItemRow } from '../../design/NewItemRow';
import { SyncStatus } from '../../sync/SyncStatus';
import { groupTasks } from '../../tasks/group-tasks';
import { TaskList } from '../../tasks/TaskList';
import { useMissingPages, useMyTasks, useTaskActions, useOpenTasks } from '../../tasks/useTasks';
import { useTaskDialog } from '../../tasks/TaskDialogProvider';
import { useViewer } from '../../tasks/useViewer';
import styles from './TasksScreen.module.css';

interface TasksScreenProps {
  /** A task without a note to open, from a notification. */
  taskId: string | undefined;
}

export function TasksScreen({ taskId }: TasksScreenProps) {
  useOpenTask(taskId);
  const missing = useMissingPages();
  return (
    <div className={styles.screen}>
      <header className={styles.header}>
        <h1>Tasks</h1>
        <div className={styles.status}>
          <SyncStatus />
        </div>
      </header>
      {missing > 0 && (
        <p className={styles.missing} role="status">
          Still getting {missing} {missing === 1 ? 'note' : 'notes'}. More tasks may appear.
        </p>
      )}
      <Tabs>
        <TabList aria-label="Tasks" className={styles.tabs ?? ''}>
          <Tab id="open">Assigned to me</Tab>
          <Tab id="done">Done</Tab>
        </TabList>
        <TabPanel id="open" className={styles.panel ?? ''}>
          <OpenTasks />
        </TabPanel>
        <TabPanel id="done" className={styles.panel ?? ''}>
          <DoneTasks />
        </TabPanel>
      </Tabs>
    </div>
  );
}

/** Waits for the task, because a reminder can be here before the device has synced. */
function useOpenTask(taskId: string | undefined): void {
  const openTaskDialog = useTaskDialog();
  const navigate = useNavigate();
  const task = useMyTasks().find(({ id, isInNote }) => id === taskId && !isInNote);
  useEffect(() => {
    if (!task) return;
    openTaskDialog({ type: 'edit', task });
    void navigate({ to: '/tasks', search: {}, replace: true });
  }, [task, openTaskDialog, navigate]);
}

function OpenTasks() {
  const openTaskDialog = useTaskDialog();
  return (
    <>
      <NewItemRow label="New task" onPress={() => openTaskDialog({ type: 'task' })} />
      <OpenTaskGroups />
    </>
  );
}

function OpenTaskGroups() {
  const viewer = useViewer();
  const { tasks, actions } = useOpenTasks();
  const groups = groupTasks(tasks, viewer);

  if (groups.length === 0) {
    return (
      <div className={styles.empty}>
        <h2>Nothing assigned to you</h2>
        <p>
          Add a task here, or type <kbd>[]</kbd> at the start of a line in any note. Both show up in
          this list.
        </p>
      </div>
    );
  }
  return groups.map(({ name, tasks: group }) => {
    const headingId = `tasks-${name.replace(' ', '-').toLowerCase()}`;
    return (
      <section key={name}>
        <h2 id={headingId} data-late={name === 'Overdue' || undefined}>
          {name}
        </h2>
        <TaskList tasks={group} actions={actions} labelledBy={headingId} />
      </section>
    );
  });
}

function DoneTasks() {
  const actions = useTaskActions();
  const tasks = useMyTasks().filter(({ done }) => done);
  if (tasks.length === 0) {
    return (
      <div className={styles.empty}>
        <h2>Nothing done yet</h2>
        <p>Tasks you tick move here.</p>
      </div>
    );
  }
  return (
    <section>
      <h2 id="tasks-done">Done</h2>
      <TaskList tasks={tasks} actions={actions} labelledBy="tasks-done" />
    </section>
  );
}
