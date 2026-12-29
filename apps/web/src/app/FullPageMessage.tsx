import type { ReactNode } from 'react';
import styles from './FullPageMessage.module.css';

interface FullPageMessageProps {
  title: string;
  children: ReactNode;
}

export function FullPageMessage({ title, children }: FullPageMessageProps) {
  return (
    <main className={styles.page}>
      <h1>{title}</h1>
      <p>{children}</p>
    </main>
  );
}
