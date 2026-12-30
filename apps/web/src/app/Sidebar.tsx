import { Link } from '@tanstack/react-router';
import { Bell, BookOpenText, House, ListTodo, NotebookText, Plus } from 'lucide-react';
import { IconButton } from '../design/Button';
import { ThemeToggle } from '../design/ThemeToggle';
import { NoteTree } from '../features/notes/NoteTree';
import { DueCount } from '../tasks/DueCount';
import { AccountMenu } from './AccountMenu';
import styles from './Sidebar.module.css';
import { useNewItem } from './useNewItem';

export function Sidebar() {
  const { label, create } = useNewItem();
  return (
    <div className={styles.sidebar}>
      <header className={styles.top}>
        <img src="/icon.svg" alt="" width={28} height={28} />
        <span className={styles.name}>Folio</span>
        <IconButton label={label} look="main" onPress={create}>
          <Plus size={18} aria-hidden />
        </IconButton>
      </header>
      <nav aria-label="Main" className={styles.main}>
        <Link to="/" activeOptions={{ exact: true }}>
          <House size={18} aria-hidden />
          Home
        </Link>
        <Link to="/notes" activeOptions={{ exact: true }}>
          <NotebookText size={18} aria-hidden />
          Notes
        </Link>
        <Link to="/tasks">
          <ListTodo size={18} aria-hidden />
          Tasks
          <DueCount />
        </Link>
        <Link to="/reminders">
          <Bell size={18} aria-hidden />
          Reminders
        </Link>
        <Link to="/blog">
          <BookOpenText size={18} aria-hidden />
          Blog
        </Link>
      </nav>
      <NoteTree />
      <footer className={styles.foot}>
        <AccountMenu />
        <ThemeToggle />
      </footer>
    </div>
  );
}
