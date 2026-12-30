import type { AddedPerson, GuestRole, SuggestedPerson } from '@folio/protocol';
import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ROLE_NAMES } from '../data/access';
import type { SharedPlace } from '../data/api';
import { Avatar } from '../design/Avatar';
import { Button, IconButton } from '../design/Button';
import { Choices } from '../design/Choices';
import { CopyAddress } from './CopyAddress';
import { PersonSearch } from './PersonSearch';
import styles from './Sharing.module.css';

interface AddPeopleProps {
  place: SharedPlace;
  taken: readonly string[];
  isOffline: boolean;
  /** Nothing can be changed right now. Searching goes on. */
  isDisabled: boolean;
  isBackFromGoogle: boolean;
  onAdd: (email: string, role: GuestRole) => Promise<AddedPerson | null>;
}

interface Added {
  person: SuggestedPerson;
  role: GuestRole;
  result: AddedPerson;
}

/** First who, then what they may do. */
export function AddPeople({ onAdd, ...props }: AddPeopleProps) {
  const { place, taken, isOffline, isDisabled, isBackFromGoogle } = props;
  const [chosen, setChosen] = useState<SuggestedPerson | null>(null);
  const [added, setAdded] = useState<Added | null>(null);
  const [isChoosingAgain, setIsChoosingAgain] = useState(false);

  const add = async (person: SuggestedPerson, role: GuestRole) => {
    const result = await onAdd(person.email, role);
    if (!result) return;
    setAdded({ person, role, result });
    setIsChoosingAgain(false);
    setChosen(null);
  };

  if (chosen) {
    return (
      <ChosenPerson
        person={chosen}
        isDisabled={isDisabled}
        onAdd={(role) => void add(chosen, role)}
        onCancel={() => {
          setIsChoosingAgain(true);
          setChosen(null);
        }}
      />
    );
  }
  return (
    <>
      <PersonSearch
        taken={taken}
        isDisabled={isOffline}
        placeId={place.id}
        isBackFromGoogle={isBackFromGoogle}
        hasFocus={isChoosingAgain}
        onChoose={(person) => {
          setAdded(null);
          setChosen(person);
        }}
      />
      {added && <WhatHappened added={added} place={place} />}
    </>
  );
}

const ROLES = (['viewer', 'editor'] as const).map((id) => ({ id, name: ROLE_NAMES[id] }));

interface ChosenPersonProps {
  person: SuggestedPerson;
  isDisabled: boolean;
  onAdd: (role: GuestRole) => void;
  onCancel: () => void;
}

function ChosenPerson({ person, isDisabled, onAdd, onCancel }: ChosenPersonProps) {
  const [role, setRole] = useState<GuestRole>('viewer');
  const name = person.name || person.email;
  const box = useRef<HTMLDivElement>(null);
  // The field that had the focus is gone, and the role is what comes next.
  useEffect(() => box.current?.querySelector<HTMLElement>('[aria-checked=true]')?.focus(), []);
  return (
    <div ref={box} className={styles.chosen}>
      <div className={styles.chosenPerson}>
        <Avatar name={name} />
        <span className={styles.person}>
          <span id="chosen-person" className={styles.name}>
            {name}
          </span>
          {person.name && <span className={styles.email}>{person.email}</span>}
        </span>
        <IconButton label="Choose someone else" onPress={onCancel}>
          <X size={18} aria-hidden />
        </IconButton>
      </div>
      <div className={styles.newLink}>
        <Choices labelledBy="chosen-person" options={ROLES} value={role} onChange={setRole} />
        <Button look="main" isDisabled={isDisabled} onPress={() => onAdd(role)}>
          Share
        </Button>
      </div>
    </div>
  );
}

function WhatHappened({ added, place }: { added: Added; place: SharedPlace }) {
  const { person, role, result } = added;
  const name = person.name || person.email;
  const what = place.type === 'page' ? 'note' : 'team';
  const message = useRef<HTMLParagraphElement>(null);
  // The Share button that had the focus is gone. Without a focus in the dialog, Escape can't close it.
  useEffect(() => message.current?.focus(), []);
  if (result !== 'waiting') {
    return (
      <p ref={message} tabIndex={-1} role="status" className={styles.hint}>
        {result === 'added'
          ? `Shared with ${name}. ${ROLE_NAMES[role]}.`
          : `${name} can already do this, through the team or as an owner.`}
      </p>
    );
  }
  const section = place.type === 'page' ? 'notes' : 'teams';
  return (
    <>
      <p ref={message} tabIndex={-1} role="status" className={styles.hint}>
        {name} has no Folio account yet. The {what} opens for them once they sign in with{' '}
        {person.name ? person.email : 'this address'}. Folio doesn&apos;t send emails, so send them
        its address:
      </p>
      <CopyAddress label={`Address of the ${what}`} path={`/${section}/${place.id}`} />
    </>
  );
}
