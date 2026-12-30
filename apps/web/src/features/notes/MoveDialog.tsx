import {
  buildTree,
  canMoveInto,
  type Page,
  type PageNode,
  type Workspace,
} from '@folio/sync-client';
import { useState } from 'react';
import { canEdit, peopleWithAccess } from '../../data/access';
import { usePages } from '../../data/NotesProvider';
import { pageTitle } from '../../data/page-title';
import { useSyncStatus } from '../../data/useSyncStatus';
import { useWorkspaces } from '../../data/workspaces';
import { Button } from '../../design/Button';
import { Dialog } from '../../design/Dialog';
import styles from './MoveDialog.module.css';
import type { Destination } from './useNoteActions';

interface MoveDialogProps {
  page: Page;
  onClose: () => void;
  onMove: (destination: Destination) => void;
}

interface Option extends Destination {
  name: string;
  depth: number;
}

function flatten(nodes: PageNode[], depth: number): Option[] {
  return nodes.flatMap(({ page, children }) => [
    { workspaceId: page.workspaceId, parentId: page.id, name: pageTitle(page), depth },
    ...flatten(children, depth + 1),
  ]);
}

const topOf = ({ id, name }: Workspace): Option => ({
  workspaceId: id,
  parentId: null,
  name: `${name}, top level`,
  depth: 0,
});

export function MoveDialog({ page, onClose, onMove }: MoveDialogProps) {
  const pages = usePages().filter(({ workspaceId }) => workspaceId === page.workspaceId);
  const { from, others } = useOtherWorkspaces(page);
  const isOnline = useSyncStatus().connection === 'online';
  const [target, setTarget] = useState<Destination>(page);
  const options = [...(from ? [topOf(from)] : []), ...flatten(buildTree(pages), 1)].filter(
    ({ parentId }) => canMoveInto(pages, page.id, parentId),
  );
  const isHere = (place: Destination) =>
    place.workspaceId === target.workspaceId && place.parentId === target.parentId;
  const to = others.find(({ id }) => id === target.workspaceId);

  const row = (option: Option, isDisabled = false) => (
    <label
      key={`${option.workspaceId}/${option.parentId}`}
      style={{ paddingLeft: 10 + option.depth * 20 }}
    >
      <input
        type="radio"
        name="destination"
        checked={isHere(option)}
        disabled={isDisabled}
        onChange={() => setTarget(option)}
      />
      <span>{option.name}</span>
    </label>
  );

  return (
    <Dialog
      title={`Move "${pageTitle(page)}"`}
      isOpen
      onClose={onClose}
      actions={
        <>
          <Button onPress={onClose}>Cancel</Button>
          <Button
            look="main"
            isDisabled={isHere(page) || (to !== undefined && !isOnline)}
            onPress={() => onMove(target)}
          >
            Move
          </Button>
        </>
      }
    >
      <fieldset className={styles.list}>
        <legend>Put it inside</legend>
        {options.map((option) => row(option))}
      </fieldset>
      {others.length > 0 && (
        <fieldset className={styles.list}>
          <legend>
            {isOnline ? 'Or somewhere else' : 'Moving it somewhere else needs a connection'}
          </legend>
          {others.map((workspace) => row(topOf(workspace), !isOnline))}
        </fieldset>
      )}
      <div role="status">{to && <AccessChange page={page} from={from} to={to} />}</div>
    </Dialog>
  );
}

/** Only an owner can take a note out of a workspace, because that decides who can open it. */
function useOtherWorkspaces(page: Page): { from: Workspace | undefined; others: Workspace[] } {
  const workspaces = useWorkspaces();
  const from = workspaces.find(({ id }) => id === page.workspaceId);
  if (from?.role !== 'owner') return { from, others: [] };
  return { from, others: workspaces.filter((other) => other !== from && canEdit(other)) };
}

interface AccessChangeProps {
  page: Page;
  from: Workspace | undefined;
  to: Workspace;
}

function AccessChange({ page, from, to }: AccessChangeProps) {
  const before = peopleWithAccess(page, from);
  const after = peopleWithAccess(page, to);
  const gain = after.filter(({ id }) => !before.some((person) => person.id === id));
  const lose = before.filter(({ id }) => !after.some((person) => person.id === id));
  const names = new Intl.ListFormat(undefined, { type: 'conjunction' });
  const listed = (people: { name: string }[]) => names.format(people.map(({ name }) => name));
  return (
    <div className={styles.change}>
      {gain.length > 0 && <p>{listed(gain)} can open it after this.</p>}
      {lose.length > 0 && <p>{listed(lose)} can&apos;t open it any more.</p>}
      {gain.length === 0 && lose.length === 0 && <p>The same people can open it after this.</p>}
      {to.role !== 'owner' && (
        <p>You&apos;re not an owner of {to.name}, so you can&apos;t move it out again.</p>
      )}
      <p>Notes inside it go along.</p>
    </div>
  );
}
