import type { PersonWithRole } from '@folio/protocol';
import { UserMinus, UserPlus } from 'lucide-react';
import { Button } from 'react-aria-components';
import { canEdit } from '../data/access';
import { useNotes } from '../data/NotesProvider';
import { Avatar } from '../design/Avatar';
import { Menu, MenuItem } from '../design/Menu';
import { personColor } from '../presence/person-color';
import styles from './AssigneeButton.module.css';
import { NOBODY, NO_ACCESS } from './assignee-words';

interface AssigneeButtonProps {
  /** A user id. */
  assignee: string | null;
  /** The text of the task, so that a screen reader says which one this is. */
  text: string;
  /** Everyone who can open the place that the task is in. */
  people: readonly PersonWithRole[];
  isReadOnly?: boolean;
  onChange: (assignee: string | null) => void;
}

/** Who is to do a task, and a menu to choose. Not shown where there is nobody to choose from. */
export function AssigneeButton(props: AssigneeButtonProps) {
  const { assignee, text, people, isReadOnly = false, onChange } = props;
  const myId = useNotes().account.user.id;
  const candidates = people.filter(canEdit);
  const isOnlyMine = assignee === null || assignee === myId;
  if (isOnlyMine && candidates.every(({ id }) => id === myId)) return null;

  const person = people.find(({ id }) => id === assignee);
  const name = assignee === null ? NOBODY : (person?.name ?? NO_ACCESS);
  const label = `Assigned to ${name}: ${text || 'Untitled task'}`;
  const face = person ? (
    <Avatar name={person.name} color={personColor(person.id)} />
  ) : assignee === null ? (
    <UserPlus size={16} aria-hidden />
  ) : (
    <UserMinus size={16} aria-hidden />
  );
  if (isReadOnly) {
    if (assignee === null) return null;
    return (
      <span className={styles.button} role="img" aria-label={label} title={name}>
        {face}
      </span>
    );
  }
  return (
    <Menu
      label={label}
      trigger={
        <Button
          className={styles.button ?? ''}
          aria-label={label}
          data-empty={assignee === null || undefined}
          data-gone={(assignee !== null && !person) || undefined}
        >
          {face}
        </Button>
      }
    >
      {candidates.map(({ id, name: choice }) => (
        <MenuItem
          key={id}
          icon={<Avatar name={choice} color={personColor(id)} />}
          current={id === assignee}
          onAction={() => id !== assignee && onChange(id)}
        >
          {id === myId ? `${choice} (you)` : choice}
        </MenuItem>
      ))}
      <MenuItem
        icon={<UserMinus size={18} />}
        current={assignee === null}
        onAction={() => assignee !== null && onChange(null)}
      >
        {NOBODY}
      </MenuItem>
    </Menu>
  );
}
