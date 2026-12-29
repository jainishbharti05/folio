import type { OpenDocument } from '@folio/sync-client';
import { useNotes } from '../data/NotesProvider';
import { Avatar } from '../design/Avatar';
import styles from './People.module.css';
import { personColor } from './person-color';
import { useOthers } from './usePresence';
import { whoIsHere, type PersonHere } from './who-is-here';

const MOST_SHOWN = 3;

/** Who else has this page open right now. */
export function People({ document }: { document: OpenDocument | null }) {
  const { account } = useNotes();
  const people = whoIsHere(useOthers(document), account.user.id);
  if (people.length === 0) return null;
  const shown = people.slice(0, MOST_SHOWN);
  const more = people.slice(MOST_SHOWN);
  return (
    <ul className={styles.people} aria-label="Also here">
      {shown.map((person) => (
        <li key={person.id} title={describe(person)}>
          <Avatar name={person.name} color={personColor(person.id)} />
          <span className={styles.name}>{describe(person)}</span>
        </li>
      ))}
      {more.length > 0 && (
        <li title={more.map(describe).join(', ')} className={styles.more}>
          <span aria-hidden>+{more.length}</span>
          <span className={styles.name}>{more.map(describe).join(', ')}</span>
        </li>
      )}
    </ul>
  );
}

function describe({ name, isMe }: PersonHere): string {
  return isMe ? 'You, in another window or on another device' : name;
}
