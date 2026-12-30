import { createRootRoute, createRoute, createRouter } from '@tanstack/react-router';
import { BlogScreen } from '../features/blog/BlogScreen';
import { Home } from '../features/home/Home';
import { InviteScreen } from '../features/invite/InviteScreen';
import { NoteScreen } from '../features/notes/NoteScreen';
import { NoteUnavailable } from '../features/notes/NoteUnavailable';
import { NotesScreen } from '../features/notes/NotesScreen';
import { FullPageMessage } from './FullPageMessage';
import { RemindersScreen } from '../features/reminders/RemindersScreen';
import { TasksScreen } from '../features/tasks/TasksScreen';
import { TeamScreen } from '../features/teams/TeamScreen';
import { Shell } from './Shell';

const root = createRootRoute({
  component: Shell,
  notFoundComponent: () => (
    <FullPageMessage title="There's nothing at this address">
      Check the link, or pick a note from the list.
    </FullPageMessage>
  ),
});

/** A task to go to, for links from Tasks and from notifications. */
function readTaskSearch({ task }: Record<string, unknown>): { task?: string } {
  return typeof task === 'string' ? { task } : {};
}

const home = createRoute({ getParentRoute: () => root, path: '/', component: Home });
const notes = createRoute({
  getParentRoute: () => root,
  path: '/notes',
  component: NotesScreen,
});
const note = createRoute({
  getParentRoute: () => notes,
  path: '$pageId',
  validateSearch: readTaskSearch,
  errorComponent: () => <NoteUnavailable reason="not-loaded" />,
  component: function OpenNote() {
    const { pageId } = note.useParams();
    const { task } = note.useSearch();
    // A new key per note gives each one a fresh editor.
    return <NoteScreen key={pageId} pageId={pageId} taskId={task} />;
  },
});

const tasks = createRoute({
  getParentRoute: () => root,
  path: '/tasks',
  validateSearch: readTaskSearch,
  component: function Tasks() {
    const { task } = tasks.useSearch();
    return <TasksScreen taskId={task} />;
  },
});

const reminders = createRoute({
  getParentRoute: () => root,
  path: '/reminders',
  component: RemindersScreen,
});

const blog = createRoute({ getParentRoute: () => root, path: '/blog', component: BlogScreen });

const team = createRoute({
  getParentRoute: () => root,
  path: '/teams/$teamId',
  component: function Team() {
    const { teamId } = team.useParams();
    return <TeamScreen key={teamId} teamId={teamId} />;
  },
});

const invite = createRoute({
  getParentRoute: () => root,
  path: '/invite/$token',
  component: function Invite() {
    const { token } = invite.useParams();
    return <InviteScreen key={token} token={token} />;
  },
});

export const router = createRouter({
  routeTree: root.addChildren([
    home,
    notes.addChildren([note]),
    tasks,
    reminders,
    blog,
    team,
    invite,
  ]),
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
