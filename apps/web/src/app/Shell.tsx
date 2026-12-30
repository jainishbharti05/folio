import { Outlet } from '@tanstack/react-router';
import { useEffect } from 'react';
import { BlogDialogsProvider } from '../blog/BlogDialogs';
import { preloadEditor } from '../features/notes/load-editor';
import { PhoneTabs } from './PhoneTabs';
import { Sidebar } from './Sidebar';
import styles from './Shell.module.css';
import { RefusedEditsDialog } from '../sharing/RefusedEditsDialog';
import { TaskDialogProvider } from '../tasks/TaskDialogProvider';
import { useNewItemShortcut } from './useNewItem';
import { useOpenFromNotification } from './useOpenFromNotification';

export function Shell() {
  return (
    <TaskDialogProvider>
      <BlogDialogsProvider>
        <Screens />
      </BlogDialogsProvider>
    </TaskDialogProvider>
  );
}

function Screens() {
  useNewItemShortcut();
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
      <RefusedEditsDialog />
    </div>
  );
}
