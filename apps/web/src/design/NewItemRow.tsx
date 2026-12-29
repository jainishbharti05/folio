import { Plus } from 'lucide-react';
import { Button } from 'react-aria-components';
import styles from './NewItemRow.module.css';

interface NewItemRowProps {
  label: string;
  onPress: () => void;
}

/** The first row of a list. It lines up with the rows below it. */
export function NewItemRow({ label, onPress }: NewItemRowProps) {
  return (
    <Button className={styles.row ?? ''} onPress={onPress}>
      <Plus size={18} aria-hidden />
      {label}
    </Button>
  );
}
