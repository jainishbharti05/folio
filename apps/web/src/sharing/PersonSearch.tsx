import { emailSchema, type SuggestedPerson } from '@folio/protocol';
import { useState } from 'react';
import { ComboBox, Input, Label, ListBox, ListBoxItem, Popover } from 'react-aria-components';
import { Avatar } from '../design/Avatar';
import { ConnectContacts } from './ConnectContacts';
import styles from './PersonSearch.module.css';
import { usePeopleSearch } from './usePeopleSearch';

interface PersonSearchProps {
  /** The addresses of everyone who is in the list already. */
  taken: readonly string[];
  isDisabled: boolean;
  /** The note or team, to come back to after a visit to Google. */
  placeId: string;
  isBackFromGoogle: boolean;
  /** Starts with the focus in the field. */
  hasFocus: boolean;
  onChoose: (person: SuggestedPerson) => void;
}

/** Finds a person by name or address. A whole address can be chosen without being suggested. */
export function PersonSearch({
  taken,
  isDisabled,
  placeId,
  isBackFromGoogle,
  hasFocus,
  onChoose,
}: PersonSearchProps) {
  const [query, setQuery] = useState('');
  const search = usePeopleSearch(query);
  const typed = emailSchema.safeParse(query).data;
  const suggested = search.people.filter(({ email }) => !taken.includes(email));
  const isNew = typed && !taken.includes(typed) && !suggested.some(({ email }) => email === typed);
  const people = isNew ? [{ name: '', email: typed }, ...suggested] : suggested;

  return (
    <div>
      <ComboBox
        className={styles.field ?? ''}
        items={people}
        inputValue={query}
        onInputChange={setQuery}
        onChange={(email) => {
          const person = people.find((one) => one.email === email);
          if (person) onChoose(person);
        }}
        menuTrigger="focus"
        autoFocus={hasFocus}
        // Without a text and without suggestions there is nothing to say.
        allowsEmptyCollection={query.trim() !== ''}
        isDisabled={isDisabled}
      >
        <Label>Share with</Label>
        <Input className={styles.input ?? ''} placeholder="Name or email address" />
        <Popover className={styles.popover ?? ''}>
          <ListBox
            className={styles.list ?? ''}
            renderEmptyState={() => (
              <p className={styles.empty}>{emptyText(typed, search.isDone)}</p>
            )}
          >
            {(person: SuggestedPerson) => (
              <ListBoxItem
                id={person.email}
                textValue={person.name || person.email}
                className={styles.item ?? ''}
              >
                <Avatar name={person.name || person.email} />
                <span className={styles.person}>
                  <span>{person.name || person.email}</span>{' '}
                  {person.name && <span className={styles.email}>{person.email}</span>}
                </span>
              </ListBoxItem>
            )}
          </ListBox>
        </Popover>
      </ComboBox>
      <ConnectContacts
        state={search.googleContacts}
        placeId={placeId}
        isBackFromGoogle={isBackFromGoogle}
      />
    </div>
  );
}

function emptyText(typed: string | undefined, isDone: boolean): string {
  if (typed) return 'This person is in the list below.';
  return isDone ? 'Nobody found. You can type a whole email address.' : 'Searching';
}
