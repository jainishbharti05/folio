import { parseTime } from '@internationalized/date';
import { X } from 'lucide-react';
import { DateInput, DateSegment, Label, TimeField } from 'react-aria-components';
import { IconButton } from '../design/Button';
import styles from './DueTimeField.module.css';

interface TimeInputProps {
  /** Such as 15:00. Null for the whole day. */
  time: string | null;
  onChange: (time: string) => void;
  /** The id of the text that names it, if there is one already. Otherwise it brings its own. */
  labelledBy?: string;
}

export function TimeInput({ time, onChange, labelledBy }: TimeInputProps) {
  return (
    <TimeField
      className={styles.time ?? ''}
      {...(labelledBy && { 'aria-labelledby': labelledBy })}
      value={time ? parseTime(time) : null}
      onChange={(next) => next && onChange(next.toString().slice(0, 5))}
    >
      {!labelledBy && <Label className={styles.label ?? ''}>Time</Label>}
      <DateInput className={styles.input ?? ''}>
        {(segment) => <DateSegment segment={segment} className={styles.segment ?? ''} />}
      </DateInput>
    </TimeField>
  );
}

interface DueTimeFieldProps {
  time: string | null;
  onChange: (time: string | null) => void;
}

/** One row: the word Time, the time itself, and a button to remove it. */
export function DueTimeField({ time, onChange }: DueTimeFieldProps) {
  return (
    <div className={styles.row}>
      <TimeInput time={time} onChange={onChange} />
      {time && (
        <IconButton label="Remove the time" onPress={() => onChange(null)}>
          <X size={16} aria-hidden />
        </IconButton>
      )}
    </div>
  );
}
