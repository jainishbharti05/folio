import type { TaskFields } from '@folio/document';
import { useOfferReach } from '../push/useOfferReach';
import { DueField } from './DueField';
import type { DueChange } from './DuePicker';

interface DueButtonProps {
  task: TaskFields;
  text: string;
  onChange: (change: DueChange) => void;
}

/** The due date of a task that is stored already, in a note or a list. */
export function DueButton({ onChange, ...props }: DueButtonProps) {
  const offerReach = useOfferReach();
  const store = (change: DueChange) => {
    onChange(change);
    if (change.due && change.remind !== 'none') offerReach();
  };
  return <DueField {...props} onChange={store} />;
}
