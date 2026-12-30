import type { Page } from '@folio/sync-client';
import { UserPlus, Users } from 'lucide-react';
import { useState } from 'react';
import { Button } from 'react-aria-components';
import { useWorkspaceOf } from '../data/workspaces';
import { PeopleDialog, ShareDialog } from './ShareDialog';
import styles from './ShareButton.module.css';
import { useIsBackFromGoogle } from './sharing-return';

/** Owners share the note here. The others see who else can open it. */
export function ShareButton({ page }: { page: Page }) {
  const isBackFromGoogle = useIsBackFromGoogle(page.id);
  const [isOpen, setIsOpen] = useState(isBackFromGoogle);
  const isOwner = page.role === 'owner';
  const workspace = useWorkspaceOf(page);
  if (!isOwner && page.people.length === 0 && !workspace) return null;
  const close = () => setIsOpen(false);
  const Icon = isOwner ? UserPlus : Users;
  return (
    <>
      <Button className={styles.button ?? ''} onPress={() => setIsOpen(true)}>
        <Icon size={18} aria-hidden />
        <span>{isOwner ? 'Share' : 'People'}</span>
      </Button>
      {isOpen && isOwner && (
        <ShareDialog page={page} isBackFromGoogle={isBackFromGoogle} onClose={close} />
      )}
      {isOpen && !isOwner && <PeopleDialog page={page} onClose={close} />}
    </>
  );
}
