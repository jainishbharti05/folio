import type { Workspace } from '@folio/sync-client';
import { useId } from 'react';
import { canEdit } from '../data/access';
import { useNotes } from '../data/NotesProvider';
import { FormRow } from './FormRow';
import { NOBODY, NO_ACCESS } from './assignee-words';
import styles from './TaskPlace.module.css';

export interface TaskPlaceChoice {
  workspaceId: string;
  assignee: string | null;
}

interface TaskPlaceProps {
  choice: TaskPlaceChoice;
  /** The lists it can go in. A task that exists stays in its own. */
  workspaces: readonly Workspace[];
  onChange: (choice: TaskPlaceChoice) => void;
}

/** Whose list a task is in and who is to do it. Not shown to someone without a team. */
export function TaskPlace({ choice, workspaces, onChange }: TaskPlaceProps) {
  const id = useId();
  const myId = useNotes().account.user.id;
  const { workspaceId, assignee } = choice;
  const workspace = workspaces.find((candidate) => candidate.id === workspaceId);
  const people = workspace?.people.filter(canEdit) ?? [];
  const isGone = assignee !== null && !people.some((person) => person.id === assignee);
  return (
    <div className={styles.place}>
      {workspaces.length > 1 && (
        <FormRow id={`${id}-list`} name="List">
          <select
            aria-labelledby={`${id}-list`}
            value={workspaceId}
            onChange={(event) => onChange({ workspaceId: event.target.value, assignee: myId })}
          >
            {workspaces.map(({ id: value, kind, name }) => (
              <option key={value} value={value}>
                {kind === 'team' ? name : 'My tasks'}
              </option>
            ))}
          </select>
        </FormRow>
      )}
      {workspace?.kind === 'team' && (
        <FormRow id={`${id}-who`} name="Assigned to">
          <select
            aria-labelledby={`${id}-who`}
            value={assignee ?? ''}
            onChange={(event) => onChange({ workspaceId, assignee: event.target.value || null })}
          >
            {isGone && <option value={assignee}>{NO_ACCESS}</option>}
            {people.map(({ id: value, name }) => (
              <option key={value} value={value}>
                {value === myId ? `${name} (you)` : name}
              </option>
            ))}
            <option value="">{NOBODY}</option>
          </select>
        </FormRow>
      )}
    </div>
  );
}
