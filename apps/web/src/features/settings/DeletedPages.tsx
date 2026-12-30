import { KEEP_DELETED_DAYS } from '@folio/protocol';
import type { DeletedPage } from '@folio/sync-client';
import { useRef } from 'react';
import { useDeletedPages } from '../../data/NotesProvider';
import { pageTitle } from '../../data/page-title';
import { useNow } from '../../data/useNow';
import { useRestorePage } from '../../data/useRestorePage';
import { useWorkspace } from '../../data/workspaces';
import { Button } from '../../design/Button';
import { Cover } from '../../design/Cover';
import { daysLeft } from './days-left';
import styles from './DeletedPages.module.css';

export function DeletedPages() {
  const pages = useDeletedPages();
  const now = useNow();
  const restore = useRestorePage();
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <section>
      <h2 id="deleted" ref={heading} tabIndex={-1} className={styles.heading}>
        Recently deleted
      </h2>
      <p className={styles.hint}>
        {pages.length === 0
          ? `Nothing here. Notes you delete can be restored for ${KEEP_DELETED_DAYS} days.`
          : `After ${KEEP_DELETED_DAYS} days they are deleted for good.`}
      </p>
      <ul aria-labelledby="deleted">
        {pages.map((page) => (
          <Row
            key={page.id}
            page={page}
            now={now}
            onRestore={() => {
              // The button goes away with its row, and the focus would be lost.
              heading.current?.focus();
              void restore(page);
            }}
          />
        ))}
      </ul>
    </section>
  );
}

interface RowProps {
  page: DeletedPage;
  now: number;
  onRestore: () => void;
}

function Row({ page, now, onRestore }: RowProps) {
  const workspace = useWorkspace(page.workspaceId);
  const place = page.kind === 'post' ? 'Blog' : workspace?.name;
  const title = pageTitle(page);
  const { pagesInside } = page;
  const inside = pagesInside === 1 ? 'with 1 note inside' : `with ${pagesInside} notes inside`;
  const days = daysLeft(page.deletedAt, now);
  return (
    <li className={styles.row}>
      <Cover cover={page.cover} className={styles.cover} />
      <div className={styles.text}>
        <strong>{title}</strong>
        <p>{[place, pagesInside > 0 && inside].filter(Boolean).join(', ')}</p>
        <p>{days === 1 ? '1 day left' : `${days} days left`}</p>
      </div>
      <Button aria-label={`Restore ${title}`} onPress={onRestore}>
        Restore
      </Button>
    </li>
  );
}
