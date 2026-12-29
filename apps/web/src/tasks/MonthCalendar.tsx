import { parseDate } from '@internationalized/date';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import {
  Calendar,
  CalendarCell,
  CalendarGrid,
  CalendarGridBody,
  CalendarGridHeader,
  CalendarHeaderCell,
  Heading,
} from 'react-aria-components';
import { IconButton } from '../design/Button';
import styles from './MonthCalendar.module.css';

interface MonthCalendarProps {
  /** Days are written as 2027-01-08. */
  day: string | null;
  today: string;
  onChange: (day: string) => void;
}

export function MonthCalendar({ day, today, onChange }: MonthCalendarProps) {
  // The month on screen. It goes to a new day, and the arrows can move it away.
  const [shown, setShown] = useState(() => parseDate(day ?? today));
  const [shownFor, setShownFor] = useState(day);
  if (day !== shownFor) {
    setShownFor(day);
    if (day) setShown(parseDate(day));
  }
  const now = parseDate(today);
  return (
    <Calendar
      aria-label="Due date"
      value={day ? parseDate(day) : null}
      onChange={(next) => onChange(next.toString())}
      focusedValue={shown}
      onFocusChange={setShown}
      firstDayOfWeek="mon"
    >
      <header className={styles.month}>
        <Heading />
        <IconButton slot="previous" label="Previous month">
          <ChevronLeft size={18} aria-hidden />
        </IconButton>
        <IconButton slot="next" label="Next month">
          <ChevronRight size={18} aria-hidden />
        </IconButton>
      </header>
      <CalendarGrid className={styles.grid ?? ''}>
        <CalendarGridHeader>
          {(day) => <CalendarHeaderCell>{day}</CalendarHeaderCell>}
        </CalendarGridHeader>
        <CalendarGridBody>
          {(date) => (
            <CalendarCell
              date={date}
              className={styles.day ?? ''}
              data-is-today={date.compare(now) === 0 || undefined}
            />
          )}
        </CalendarGridBody>
      </CalendarGrid>
    </Calendar>
  );
}
