import type { ReactNode } from 'react';
import { Dialog as AriaDialog, Heading, Modal, ModalOverlay } from 'react-aria-components';
import styles from './Dialog.module.css';

interface DialogProps {
  title: string;
  isOpen: boolean;
  onClose: () => void;
  children: ReactNode;
  /** For forms with more than a line or two. */
  isWide?: boolean;
  /** The buttons at the bottom. */
  actions: ReactNode;
  /** Only its own buttons close it, because something has to be decided. */
  mustAnswer?: boolean;
}

export function Dialog({
  title,
  isOpen,
  onClose,
  children,
  isWide,
  actions,
  mustAnswer = false,
}: DialogProps) {
  const closeWhenAsked = (open: boolean) => {
    if (!open) onClose();
  };
  return (
    <ModalOverlay
      isOpen={isOpen}
      onOpenChange={closeWhenAsked}
      isDismissable={!mustAnswer}
      isKeyboardDismissDisabled={mustAnswer}
      className={styles.scrim ?? ''}
    >
      <Modal className={styles.modal ?? ''} data-wide={isWide}>
        <AriaDialog className={styles.dialog ?? ''}>
          <Heading slot="title" className={styles.title ?? ''}>
            {title}
          </Heading>
          <div className={styles.body}>{children}</div>
          <div className={styles.actions}>{actions}</div>
        </AriaDialog>
      </Modal>
    </ModalOverlay>
  );
}
