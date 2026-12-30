import { Link } from '@tanstack/react-router';
import { Bell, BookOpenText, House, ListTodo, NotebookText } from 'lucide-react';
import { AccountMenu } from './AccountMenu';
import styles from './PhoneTabs.module.css';

export function PhoneTabs() {
  return (
    <div className={styles.bar}>
      <nav className={styles.tabs} aria-label="Main">
        <Link to="/" activeOptions={{ exact: true }}>
          <House aria-hidden />
          Home
        </Link>
        <Link to="/notes">
          <NotebookText aria-hidden />
          Notes
        </Link>
        <Link to="/tasks">
          <ListTodo aria-hidden />
          Tasks
        </Link>
        <Link to="/reminders">
          <Bell aria-hidden />
          Reminders
        </Link>
        <Link to="/blog">
          <BookOpenText aria-hidden />
          Blog
        </Link>
      </nav>
      <AccountMenu compact />
    </div>
  );
}
