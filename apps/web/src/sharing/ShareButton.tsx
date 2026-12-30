import type { Page } from '@folio/sync-client';
import { UserPlus, Users } from 'lucide-react';
import { useState } from 'react';
import { Button } from 'react-aria-components';
import { PeopleDialog, ShareDialog } from './ShareDialog';
import styles from './ShareButton.module.css';

/** Owners share the note here. The others see who else can open it. */
export function ShareButton({ page }: { page: Page }) {
  const [isOpen, setIsOpen] = useState(false);
  const isOwner = page.role === 'owner';
  if (!isOwner && page.people.length === 0) return null;
  const close = () => setIsOpen(false);
  const Icon = isOwner ? UserPlus : Users;
  return (
    <>
      <Button className={styles.button ?? ''} onPress={() => setIsOpen(true)}>
        <Icon size={18} aria-hidden />
        <span>{isOwner ? 'Share' : 'People'}</span>
      </Button>
      {isOpen && isOwner && <ShareDialog page={page} onClose={close} />}
      {isOpen && !isOwner && <PeopleDialog page={page} onClose={close} />}
    </>
  );
}
