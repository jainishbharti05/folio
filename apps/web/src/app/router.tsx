import { createRootRoute, createRoute, createRouter, Navigate } from '@tanstack/react-router';
import { PublishedPost } from '../blog/PublishedPost';
import { useIsBlogPost } from '../data/access';
import { usePages } from '../data/NotesProvider';
import { useSyncStatus } from '../data/useSyncStatus';
import { BlogScreen } from '../features/blog/BlogScreen';
import { Home } from '../features/home/Home';
import { InviteScreen } from '../features/invite/InviteScreen';
import { NoteScreen } from '../features/notes/NoteScreen';
import { NoteUnavailable } from '../features/notes/NoteUnavailable';
import { NotesScreen } from '../features/notes/NotesScreen';
import { FullPageMessage } from './FullPageMessage';
import { RemindersScreen } from '../features/reminders/RemindersScreen';
import { SettingsScreen } from '../features/settings/SettingsScreen';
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
    const page = usePages().find(({ id }) => id === pageId);
    const isBlogPost = useIsBlogPost();
    // Tasks, reminders and shared addresses lead here without knowing what kind of page it is.
    if (page && isBlogPost(page)) {
      return (
        <Navigate to="/blog/$pageId" params={{ pageId }} search={task ? { task } : {}} replace />
      );
    }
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
const post = createRoute({
  getParentRoute: () => root,
  path: '/blog/$pageId',
  validateSearch: readTaskSearch,
  errorComponent: () => <NoteUnavailable reason="not-loaded" />,
  component: function OpenPost() {
    const { pageId } = post.useParams();
    const { task } = post.useSearch();
    const isListed = usePages().some(({ id }) => id === pageId);
    const { lastSyncedAt, connection } = useSyncStatus();
    if (!isListed) {
      // On a new device the list comes a moment later, and it may be their own post.
      if (lastSyncedAt === null && connection !== 'offline') return null;
      return (
        <PublishedPost
          key={pageId}
          pageId={pageId}
          otherwise={<NoteUnavailable reason="no-post" />}
        />
      );
    }
    return <NoteScreen key={pageId} pageId={pageId} taskId={task} />;
  },
});

const settings = createRoute({
  getParentRoute: () => root,
  path: '/settings',
  component: SettingsScreen,
});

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
    post,
    settings,
    team,
    invite,
  ]),
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
