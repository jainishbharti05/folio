import type { ReactNode } from 'react';
import styles from './FormRow.module.css';

interface FormRowProps {
  /** The id of the name, for the fields that it labels. */
  id: string;
  name: string;
  children: ReactNode;
}

/** A name on the left with its choices beside it, or below it on a phone. */
export function FormRow({ id, name, children }: FormRowProps) {
  return (
    <div className={styles.row}>
      <span id={id} className={styles.name}>
        {name}
      </span>
      <div className={styles.options}>{children}</div>
    </div>
  );
}
