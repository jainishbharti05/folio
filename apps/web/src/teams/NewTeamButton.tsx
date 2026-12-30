import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Button } from 'react-aria-components';
import { NewTeamDialog } from './NewTeamDialog';

/** Looks like the rows around it, so each place gives it its own class. */
export function NewTeamButton({ className }: { className: string | undefined }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <Button className={className ?? ''} onPress={() => setIsOpen(true)}>
        <Plus size={16} aria-hidden />
        New team
      </Button>
      {isOpen && <NewTeamDialog onClose={() => setIsOpen(false)} />}
    </>
  );
}
