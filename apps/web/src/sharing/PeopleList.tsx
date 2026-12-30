import type { Role } from '@folio/protocol';
import { ChevronDown, Crown, Eye, PenLine, UserMinus } from 'lucide-react';
import { ROLE_NAMES } from '../data/access';
import { Avatar } from '../design/Avatar';
import { Button } from '../design/Button';
import { Menu, MenuItem } from '../design/Menu';
import { personColor } from '../presence/person-color';
import styles from './Sharing.module.css';

export interface ListedPerson {
  id: string;
  name: string;
  role: Role;
  /** Only owners get to see it. */
  email?: string;
  canChange?: boolean;
}

interface PeopleListProps {
  people: readonly ListedPerson[];
  myId: string;
  isDisabled?: boolean;
  /** Null takes the access away. Without this, the roles are only shown. */
  onChange?: (userId: string, role: Role | null) => void;
}

export function PeopleList({ people, myId, isDisabled = false, onChange }: PeopleListProps) {
  return (
    <ul className={styles.people}>
      {people.map((person) => (
        <li key={person.id}>
          <Avatar name={person.name} color={personColor(person.id)} />
          <span className={styles.person}>
            <span className={styles.name}>
              {person.name}
              {person.id === myId && ' (you)'}
            </span>
            {person.email && <span className={styles.email}>{person.email}</span>}
          </span>
          {onChange && person.canChange && person.id !== myId ? (
            <RoleMenu
              person={person}
              isDisabled={isDisabled}
              onChange={(role) => onChange(person.id, role)}
            />
          ) : (
            <span className={styles.role}>{ROLE_NAMES[person.role]}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

const ROLE_ICONS = { viewer: Eye, editor: PenLine, owner: Crown } as const;

interface RoleMenuProps {
  person: ListedPerson;
  isDisabled: boolean;
  onChange: (role: Role | null) => void;
}

function RoleMenu({ person: { name, role }, isDisabled, onChange }: RoleMenuProps) {
  return (
    <Menu
      label={`What ${name} may do`}
      trigger={
        <Button isDisabled={isDisabled} aria-label={`${name}: ${ROLE_NAMES[role]}`}>
          {ROLE_NAMES[role]}
          <ChevronDown size={14} aria-hidden />
        </Button>
      }
    >
      {(['viewer', 'editor', 'owner'] as const).map((choice) => {
        const Icon = ROLE_ICONS[choice];
        return (
          <MenuItem
            key={choice}
            icon={<Icon size={18} />}
            current={choice === role}
            onAction={() => choice !== role && onChange(choice)}
          >
            {ROLE_NAMES[choice]}
          </MenuItem>
        );
      })}
      <MenuItem icon={<UserMinus size={18} />} danger onAction={() => onChange(null)}>
        Remove
      </MenuItem>
    </Menu>
  );
}
