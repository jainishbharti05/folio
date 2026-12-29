import { parseTime } from '@internationalized/date';
import { X } from 'lucide-react';
import { DateInput, DateSegment, Label, TimeField } from 'react-aria-components';
import { IconButton } from '../design/Button';
import styles from './DueTimeField.module.css';

interface DueTimeFieldProps {
  /** Such as 15:00. Null for the whole day. */
  time: string | null;
  onChange: (time: string | null) => void;
}

export function DueTimeField({ time, onChange }: DueTimeFieldProps) {
  return (
    <div className={styles.row}>
      <TimeField
        className={styles.time ?? ''}
        value={time ? parseTime(time) : null}
        onChange={(next) => next && onChange(next.toString().slice(0, 5))}
      >
        <Label className={styles.label ?? ''}>Time</Label>
        <DateInput className={styles.input ?? ''}>
          {(segment) => <DateSegment segment={segment} className={styles.segment ?? ''} />}
        </DateInput>
      </TimeField>
      {time && (
        <IconButton label="Remove the time" onPress={() => onChange(null)}>
          <X size={16} aria-hidden />
        </IconButton>
      )}
    </div>
  );
}
