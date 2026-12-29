import { Link } from '@tanstack/react-router';
import { formatEdited } from '../../data/format-date';
import { usePages } from '../../data/NotesProvider';
import { pageTitle } from '../../data/page-title';
import { useCreateNote } from '../../data/useCreateNote';
import { useNow } from '../../data/useNow';
import { Button } from '../../design/Button';
import { Cover } from '../../design/Cover';
import { SyncStatus } from '../../sync/SyncStatus';
import { UnsentMark } from '../../sync/UnsentMark';
import styles from './Home.module.css';

const RECENT_COUNT = 8;

export function Home() {
  const pages = usePages();
  const now = useNow();
  const createNote = useCreateNote();
  const recent = pages.toSorted((a, b) => b.updatedAt - a.updatedAt).slice(0, RECENT_COUNT);
  const today = new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(now);

  return (
    <div className={styles.screen}>
      <header className={styles.header}>
        <h1>{today}</h1>
        <div className={styles.status}>
          <SyncStatus />
        </div>
      </header>
      {recent.length === 0 ? (
        <div className={styles.empty}>
          <h2>Write your first note</h2>
          <p>It saves on this device as you type, with or without a connection.</p>
          <Button look="main" onPress={() => void createNote()}>
            New note
          </Button>
        </div>
      ) : (
        <>
          <h2>Pick up where you left off</h2>
          <ul className={styles.cards}>
            {recent.map((page) => (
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
        </>
      )}
    </div>
  );
}
