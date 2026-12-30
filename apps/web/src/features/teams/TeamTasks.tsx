import type { ListedTask, Workspace } from '@folio/sync-client';
import { canEdit } from '../../data/access';
import { useNotes } from '../../data/NotesProvider';
import { NewItemRow } from '../../design/NewItemRow';
import { groupByPerson } from '../../tasks/group-tasks';
import { useTaskDialog } from '../../tasks/TaskDialogProvider';
import { TaskList } from '../../tasks/TaskList';
import { useOpenTasks, useWorkspaceTasks, type TaskActions } from '../../tasks/useTasks';
import styles from './TeamScreen.module.css';

/** What is open in the team, by the person who is to do it. */
export function TeamTasks({ team }: { team: Workspace }) {
  const { account } = useNotes();
  const openTaskDialog = useTaskDialog();
  const { tasks, actions } = useOpenTasks(useWorkspaceTasks(team.id));
  const groups = groupByPerson(tasks, team.people, account.user.id);
  return (
    <section aria-labelledby="team-tasks">
      <h2 id="team-tasks">Open tasks</h2>
      {canEdit(team) && (
        <NewItemRow
          label="New task"
          onPress={() => openTaskDialog({ type: 'task', workspaceId: team.id })}
        />
      )}
      {groups.length === 0 && <p className={styles.hint}>Nothing is open in this team.</p>}
      {groups.map(({ id, name, tasks: group }) => (
        <PersonTasks key={id} id={id} name={name} tasks={group} actions={actions} />
      ))}
    </section>
  );
}

interface PersonTasksProps {
  id: string;
  name: string;
  tasks: readonly ListedTask[];
  actions: TaskActions;
}

function PersonTasks({ id, name, tasks, actions }: PersonTasksProps) {
  const headingId = `tasks-of-${id}`;
  return (
    <>
      <h3 id={headingId}>{name}</h3>
      <TaskList tasks={tasks} actions={actions} labelledBy={headingId} />
    </>
  );
}
