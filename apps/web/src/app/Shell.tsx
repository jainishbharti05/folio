import { Outlet } from '@tanstack/react-router';
import { useEffect } from 'react';
import { preloadEditor } from '../features/notes/load-editor';
import { PhoneTabs } from './PhoneTabs';
import { Sidebar } from './Sidebar';
import styles from './Shell.module.css';
import { useNewNoteShortcut } from './useNewNoteShortcut';
import { useOpenFromNotification } from './useOpenFromNotification';

export function Shell() {
  useNewNoteShortcut();
  useOpenFromNotification();
  useEffect(preloadEditor, []);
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
