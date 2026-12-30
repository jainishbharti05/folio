import { Button } from '../../design/Button';
import { UpdateButton } from '../../update/UpdateButton';
import styles from './NoteUnavailable.module.css';

const MESSAGES = {
  missing: {
    title: "This note isn't here",
    text: "It was deleted, or it isn't shared with you any more.",
  },
  'no-post': {
    title: "This post isn't here",
    text: "It isn't published, or it was deleted.",
  },
  'not-here': {
    title: "This note isn't on this device yet",
    text: 'It opens as soon as there is a connection.',
  },
  unreadable: {
    title: "Couldn't open this note",
    text: 'Reading it from this device failed. The note was not changed.',
  },
  'not-loaded': {
    title: "Couldn't open the editor",
    text: "Your notes on this device are safe. If trying again doesn't help, check your connection.",
  },
  'newer-version': {
    title: 'Update Folio to open this note',
    text: 'It was changed by a newer version of the app. Your edits on this device are safe.',
  },
} as const;

export type UnavailableReason = keyof typeof MESSAGES;

export function NoteUnavailable({ reason }: { reason: UnavailableReason }) {
  const { title, text } = MESSAGES[reason];
  return (
    <div className={styles.message}>
      <h1>{title}</h1>
      <p>{text}</p>
      {reason === 'newer-version' && <UpdateButton />}
      {(reason === 'unreadable' || reason === 'not-loaded') && (
        <Button look="main" onPress={() => window.location.reload()}>
          Try again
        </Button>
      )}
    </div>
  );
}
