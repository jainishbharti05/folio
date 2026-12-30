import { useInviteOffer } from '../features/invite/invite-offer';
import { InviteOfferText } from '../features/invite/InviteOfferText';
import { SignIn } from '../features/sign-in/SignIn';

/** People see what they are invited to before they sign in, and come back to it after. */
export function InviteSignIn({ token }: { token: string }) {
  const offer = useInviteOffer(token);
  return (
    <SignIn
      reachable
      returnTo={window.location.pathname}
      intro={<InviteOfferText offer={offer} />}
    />
  );
}
