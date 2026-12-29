import { createRootRoute, createRoute, createRouter } from '@tanstack/react-router';
import { Home } from '../features/home/Home';
import { NoteScreen } from '../features/notes/NoteScreen';
import { NoteUnavailable } from '../features/notes/NoteUnavailable';
import { NotesScreen } from '../features/notes/NotesScreen';
import { FullPageMessage } from './FullPageMessage';
import { Shell } from './Shell';

const root = createRootRoute({
  component: Shell,
  notFoundComponent: () => (
    <FullPageMessage title="There's nothing at this address">
      Check the link, or pick a note from the list.
    </FullPageMessage>
  ),
});

const home = createRoute({ getParentRoute: () => root, path: '/', component: Home });
const notes = createRoute({
  getParentRoute: () => root,
  path: '/notes',
  component: NotesScreen,
});
const note = createRoute({
  getParentRoute: () => notes,
  path: '$pageId',
  errorComponent: () => <NoteUnavailable reason="not-loaded" />,
  component: function OpenNote() {
    const { pageId } = note.useParams();
    // A new key per note gives each one a fresh editor.
    return <NoteScreen key={pageId} pageId={pageId} />;
  },
});

export const router = createRouter({
  routeTree: root.addChildren([home, notes.addChildren([note])]),
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
