import { Outlet } from '@tanstack/react-router';
import { PhoneTabs } from './PhoneTabs';
import { Sidebar } from './Sidebar';
import styles from './Shell.module.css';
import { useNewNoteShortcut } from './useNewNoteShortcut';

export function Shell() {
  useNewNoteShortcut();
  return (
    <div className={styles.app}>
      <a className={styles.skip} href="#main">
        Skip to content
      </a>
      <Sidebar />
      <main id="main" tabIndex={-1} className={styles.main}>
        <Outlet />
      </main>
      <PhoneTabs />
    </div>
  );
}
