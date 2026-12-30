import type { GuestRole, Role, WaitingPerson } from '@folio/protocol';
import { ChevronDown, Crown, Eye, PenLine, UserMinus, type LucideIcon } from 'lucide-react';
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
  /** Added by their address, and not signed in with it yet. */
  waiting?: readonly WaitingPerson[];
  onChangeWaiting?: (email: string, role: GuestRole | null) => void;
}

export function PeopleList({
  people,
  myId,
  isDisabled = false,
  onChange,
  waiting = [],
  onChangeWaiting,
}: PeopleListProps) {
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
              name={person.name}
              role={person.role}
              choices={ALL_ROLES}
              isDisabled={isDisabled}
              onChange={(role) => onChange(person.id, role)}
            />
          ) : (
            <span className={styles.role}>{ROLE_NAMES[person.role]}</span>
          )}
        </li>
      ))}
      {waiting.map(({ email, role }) => (
        <li key={email}>
          <Avatar name={email} />
          <span className={styles.person}>
            <span className={styles.name}>{email}</span>
            <span className={styles.email}>Hasn&apos;t signed in to Folio yet</span>
          </span>
          <RoleMenu
            name={email}
            role={role}
            choices={GUEST_ROLES}
            isDisabled={isDisabled}
            onChange={(choice) => onChangeWaiting?.(email, choice)}
          />
        </li>
      ))}
    </ul>
  );
}

const ROLE_ICONS: Record<Role, LucideIcon> = { viewer: Eye, editor: PenLine, owner: Crown };

const GUEST_ROLES = ['viewer', 'editor'] as const;
const ALL_ROLES = [...GUEST_ROLES, 'owner'] as const;

interface RoleMenuProps<Choice extends Role> {
  name: string;
  role: Role;
  choices: readonly Choice[];
  isDisabled: boolean;
  onChange: (role: Choice | null) => void;
}

function RoleMenu<Choice extends Role>(props: RoleMenuProps<Choice>) {
  const { name, role, choices, isDisabled, onChange } = props;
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
      {choices.map((choice) => {
        const Icon: LucideIcon = ROLE_ICONS[choice];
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
