import type { ReactNode } from 'react';
import { ToggleButton, ToggleButtonGroup } from 'react-aria-components';
import styles from './Choices.module.css';

interface ChoicesProps<Id extends string> {
  /** The id of the text that says what is chosen here. */
  labelledBy: string;
  options: readonly { id: Id; name: ReactNode }[];
  /** Null if none of these is what was chosen. */
  value: Id | null;
  onChange: (id: Id) => void;
}

/** A few options side by side, of which one counts. */
export function Choices<Id extends string>(props: ChoicesProps<Id>) {
  const { labelledBy, options, value, onChange } = props;
  return (
    <ToggleButtonGroup
      aria-labelledby={labelledBy}
      className={styles.group ?? ''}
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={value === null ? [] : [value]}
      onSelectionChange={([id]) => id !== undefined && onChange(id as Id)}
    >
      {options.map(({ id, name }) => (
        <ToggleButton key={id} id={id} className={styles.choice ?? ''}>
          {name}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
