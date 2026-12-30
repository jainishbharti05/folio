import { coverSchema, DEFAULT_COVER } from '@folio/document';
import { Cover } from '../../design/Cover';
import type { Offer } from './invite-offer';
import styles from './InviteOfferText.module.css';

const WHAT_YOU_MAY_DO = {
  page: {
    viewer: 'You will be able to read it.',
    editor: 'You will be able to read it and write in it.',
  },
  team: {
    viewer: "You will be able to read all of the team's notes.",
    editor: "You will be able to read and write all of the team's notes.",
  },
};

/** Who invites to what. The same words before and after signing in. */
export function InviteOfferText({ offer }: { offer: Offer }) {
  switch (offer.state) {
    case 'checking':
      return <p role="status">Checking the link</p>;
    case 'unreachable':
      return (
        <>
          <h1>Couldn&apos;t check the link</h1>
          <p>It needs a connection. Try again in a moment.</p>
        </>
      );
    case 'unknown':
      return (
        <>
          <h1>This link doesn&apos;t work</h1>
          <p>Check that you have all of it, or ask for a new one.</p>
        </>
      );
    case 'ended':
      return (
        <>
          <h1>This link no longer works</h1>
          <p>Ask {offer.invitedBy} for a new one.</p>
        </>
      );
    case 'open': {
      const cover = coverSchema.safeParse(offer.cover).data ?? DEFAULT_COVER;
      return (
        <>
          <Cover cover={cover} className={styles.cover} />
          <p>
            {offer.invitedBy} invites you to {offer.type === 'page' ? 'a note' : 'a team'}
          </p>
          <h1>{offer.name || 'Untitled'}</h1>
          <p>{WHAT_YOU_MAY_DO[offer.type][offer.role]}</p>
        </>
      );
    }
  }
}
