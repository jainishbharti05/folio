import { Check } from 'lucide-react';
import styles from './TaskCheckbox.module.css';

interface TaskCheckboxProps {
  text: string;
  done: boolean;
  isReadOnly?: boolean;
  onChange: (done: boolean) => void;
}

export function TaskCheckbox({ text, done, isReadOnly = false, onChange }: TaskCheckboxProps) {
  return (
    <label className={styles.checkbox}>
      <input
        type="checkbox"
        checked={done}
        disabled={isReadOnly}
        aria-label={text || 'Untitled task'}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span aria-hidden>
        <Check size={13} strokeWidth={3} />
      </span>
    </label>
  );
}
