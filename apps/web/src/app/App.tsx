import { RouterProvider } from '@tanstack/react-router';
import { NotesProvider } from '../data/NotesProvider';
import { NoticeProvider } from '../design/Notice';
import { PushProvider } from '../push/PushProvider';
import { SignIn } from '../features/sign-in/SignIn';
import { FullPageMessage } from './FullPageMessage';
import { router } from './router';
import { SessionExpired } from './SessionExpired';
import { useSession } from './useSession';

export function App() {
  const session = useSession();

  if (session.state === 'checking') return null;
  if (session.state === 'signed-out') return <SignIn reachable={session.reachable} />;
  return (
    <NoticeProvider>
      <NotesProvider
        account={session.account}
        unavailable={
          <FullPageMessage title="This browser won't let Folio store notes">
            Private windows and some privacy settings block storage. Open Folio in a normal window,
            or allow it to store data.
          </FullPageMessage>
        }
      >
        {session.expired && <SessionExpired />}
        <PushProvider>
          <RouterProvider router={router} />
        </PushProvider>
      </NotesProvider>
    </NoticeProvider>
  );
}
