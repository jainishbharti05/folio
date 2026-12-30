import { buildTree, type PageNode } from '@folio/sync-client';
import { Link } from '@tanstack/react-router';
import { ChevronRight, PenLine, Plus } from 'lucide-react';
import { useState } from 'react';
import { useSharedPages } from '../../data/access';
import { usePages, usePersonalWorkspace } from '../../data/NotesProvider';
import { pageTitle } from '../../data/page-title';
import { useCreateNote } from '../../data/useCreateNote';
import { IconButton } from '../../design/Button';
import { Cover } from '../../design/Cover';
import { NoteMenu } from './NoteMenu';
import { UnsentMark } from '../../sync/UnsentMark';
import styles from './NoteTree.module.css';

/** The notes of each place they can be in. */
export function NoteTree() {
  return (
    <div className={styles.sections}>
      <MyNotes />
      <SharedNotes />
    </div>
  );
}

function SharedNotes() {
  const tree = buildTree(useSharedPages());
  if (tree.length === 0) return null;
  return (
    <nav aria-labelledby="shared-notes">
      <div className={styles.heading}>
        <h2 id="shared-notes">Shared with me</h2>
      </div>
      <Branch nodes={tree} depth={0} />
    </nav>
  );
}

function MyNotes() {
  const workspace = usePersonalWorkspace();
  const tree = buildTree(usePages().filter(({ workspaceId }) => workspaceId === workspace.id));
  const createNote = useCreateNote();
  return (
    <nav aria-labelledby="my-notes">
      <div className={styles.heading}>
        <h2 id="my-notes">My notes</h2>
        <IconButton
          label="New drawing in My notes"
          onPress={() => void createNote({ kind: 'drawing' })}
        >
          <PenLine size={16} aria-hidden />
        </IconButton>
        <IconButton label="New note in My notes" onPress={() => void createNote()}>
          <Plus size={16} aria-hidden />
        </IconButton>
      </div>
      {tree.length === 0 ? (
        <p className={styles.empty}>Notes you write appear here.</p>
      ) : (
        <Branch nodes={tree} depth={0} />
      )}
    </nav>
  );
}

function Branch({ nodes, depth }: { nodes: PageNode[]; depth: number }) {
  return (
    <ul>
      {nodes.map((node) => (
        <Row key={node.page.id} node={node} depth={depth} />
      ))}
    </ul>
  );
}

function Row({ node: { page, children }, depth }: { node: PageNode; depth: number }) {
  const [open, setOpen] = useState(true);
  const title = pageTitle(page);
  return (
    <li>
      <div className={styles.row} style={{ paddingLeft: depth * 16 }}>
        {children.length > 0 ? (
          <button
            type="button"
            className={styles.toggle}
            aria-expanded={open}
            aria-label={`Notes inside ${title}`}
            onClick={() => setOpen(!open)}
          >
            <ChevronRight size={14} aria-hidden />
          </button>
        ) : (
          <span className={styles.toggle} />
        )}
        <Link to="/notes/$pageId" params={{ pageId: page.id }} className={styles.link}>
          <Cover cover={page.cover} className={styles.chip} />
          <span>{title}</span>
          <UnsentMark pageId={page.id} />
        </Link>
        <div className={styles.menu}>
          <NoteMenu page={page} />
        </div>
      </div>
      {open && children.length > 0 && <Branch nodes={children} depth={depth + 1} />}
    </li>
  );
}
