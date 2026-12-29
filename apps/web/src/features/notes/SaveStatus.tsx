import { getPlainText } from '@folio/document';
import type { OpenDocument } from '@folio/sync-client';
import { HardDrive, TriangleAlert } from 'lucide-react';
import { useEffect, useSyncExternalStore } from 'react';
import { Button } from '../../design/Button';
import { useNotice } from '../../design/Notice';
import styles from './SaveStatus.module.css';

/**
 * Saving takes a few milliseconds, so it is not shown: the words would only flicker.
 * There is no server copy yet, so the best state is "Saved on this device".
 */
export function SaveStatus({ document }: { document: OpenDocument }) {
  const failed = useSyncExternalStore(document.subscribe, document.getSaveState) === 'failed';
  const showNotice = useNotice();
  useWarnBeforeClosing(failed);

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(getPlainText(document.doc));
      showNotice({ text: 'Copied the note' });
    } catch {
      showNotice({ text: "The browser didn't allow copying. Select the text and copy it." });
    }
  };

  return (
    <>
      <div role="status" className={`${styles.status} ${failed ? styles.failed : ''}`}>
        {failed ? <TriangleAlert size={18} aria-hidden /> : <HardDrive size={18} aria-hidden />}
        <span>{failed ? 'Not saved. This device may be full' : 'Saved on this device'}</span>
      </div>
      {failed && <Button onPress={() => void copyText()}>Copy text</Button>}
    </>
  );
}

/** Asks before the tab closes while the last edits exist only in memory. */
function useWarnBeforeClosing(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [active]);
}
