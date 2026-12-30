import { buildTree, canMoveInto, type Page, type PageNode } from '@folio/sync-client';
import { useState } from 'react';
import { useWorkspaceOf } from '../../data/access';
import { usePages } from '../../data/NotesProvider';
import { pageTitle } from '../../data/page-title';
import { Button } from '../../design/Button';
import { Dialog } from '../../design/Dialog';
import styles from './MoveDialog.module.css';

interface MoveDialogProps {
  page: Page;
  isOpen: boolean;
  onClose: () => void;
  onMove: (parentId: string | null) => void;
}

interface Destination {
  id: string | null;
  name: string;
  depth: number;
}

function flatten(nodes: PageNode[], depth: number): Destination[] {
  return nodes.flatMap(({ page, children }) => [
    { id: page.id, name: pageTitle(page), depth },
    ...flatten(children, depth + 1),
  ]);
}

export function MoveDialog({ page, isOpen, onClose, onMove }: MoveDialogProps) {
  const workspace = useWorkspaceOf(page);
  const pages = usePages().filter(({ workspaceId }) => workspaceId === page.workspaceId);
  const [target, setTarget] = useState<string | null>(page.parentId);
  const destinations: Destination[] = [
    { id: null, name: `${workspace?.name}, top level`, depth: 0 },
    ...flatten(buildTree(pages), 1),
  ].filter(({ id }) => canMoveInto(pages, page.id, id));

  return (
    <Dialog
      title={`Move "${pageTitle(page)}"`}
      isOpen={isOpen}
      onClose={onClose}
      actions={
        <>
          <Button onPress={onClose}>Cancel</Button>
          <Button look="main" isDisabled={target === page.parentId} onPress={() => onMove(target)}>
            Move
          </Button>
        </>
      }
    >
      <fieldset className={styles.list}>
        <legend>Put it inside</legend>
        {destinations.map(({ id, name, depth }) => (
          <label key={id ?? 'top'} style={{ paddingLeft: 10 + depth * 20 }}>
            <input
              type="radio"
              name="destination"
              checked={target === id}
              onChange={() => setTarget(id)}
            />
            <span>{name}</span>
          </label>
        ))}
      </fieldset>
    </Dialog>
  );
}
