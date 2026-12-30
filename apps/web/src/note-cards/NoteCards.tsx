import type { Page } from '@folio/sync-client';
import { Link } from '@tanstack/react-router';
import { formatEdited } from '../data/format-date';
import { pageTitle } from '../data/page-title';
import { useNow } from '../data/useNow';
import { Cover } from '../design/Cover';
import { UnsentMark } from '../sync/UnsentMark';
import styles from './NoteCards.module.css';

/** Notes as books on a shelf, in the order they are given. */
export function NoteCards({ pages }: { pages: readonly Page[] }) {
  const now = useNow();
  return (
    <ul className={styles.cards}>
      {pages.map((page) => (
        <li key={page.id}>
          <Link to="/notes/$pageId" params={{ pageId: page.id }} className={styles.card}>
            <Cover cover={page.cover} className={styles.cover} />
            <span className={styles.text}>
              <span className={styles.title}>{pageTitle(page)}</span>
              <span className={styles.edited}>
                {formatEdited(page.updatedAt, now)}
                <UnsentMark pageId={page.id} />
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
