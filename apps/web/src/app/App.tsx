import { INVITE_PATH } from '@folio/protocol';
import { RouterProvider } from '@tanstack/react-router';
import { NotesProvider } from '../data/NotesProvider';
import { NoticeProvider } from '../design/Notice';
import { PushProvider } from '../push/PushProvider';
import { SignIn } from '../features/sign-in/SignIn';
import { InviteSignIn } from './InviteSignIn';
import { FullPageMessage } from './FullPageMessage';
import { router } from './router';
import { SessionExpired } from './SessionExpired';
import { useSession } from './useSession';

function inviteTokenOf(path: string): string | null {
  return path.startsWith(INVITE_PATH) ? path.slice(INVITE_PATH.length) : null;
}

export function App() {
  const session = useSession();

  if (session.state === 'checking') return null;
  if (session.state === 'signed-out') {
    const token = inviteTokenOf(window.location.pathname);
    if (token && session.reachable) return <InviteSignIn token={token} />;
    // Someone who was sent the address of a note or a team comes back to it after signing in.
    return <SignIn reachable={session.reachable} returnTo={window.location.pathname} />;
  }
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
