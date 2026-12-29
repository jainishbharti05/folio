import { getPlainText } from '@folio/document';
import type { ConnectionState, OpenDocument, PageState, SaveState } from '@folio/sync-client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Button as AriaButton, Dialog, DialogTrigger, Popover } from 'react-aria-components';
import { useLasting } from '../data/useLasting';
import { useSyncProgress, useSyncStatus } from '../data/useSyncStatus';
import { Button } from '../design/Button';
import { useNotice } from '../design/Notice';
import { describeSync, SHOW_SYNCING_AFTER_MS } from './sync-label';
import { SyncDetails } from './SyncDetails';
import styles from './SyncStatus.module.css';

/** Where the work is: on this device only, or on the server too. Press it for details. */
export function SyncStatus({ document }: { document?: OpenDocument }) {
  const save = useSaveState(document);
  const { connection } = useSyncStatus();
  const progress = useSyncProgress(document?.pageId);
  const isLate = useIsLate(connection, progress);
  const { text, Icon, tone } = describeSync({ save, connection, progress, isLate });

  return (
    <>
      <DialogTrigger>
        <AriaButton className={styles.status ?? ''} data-tone={tone}>
          <Icon size={18} aria-hidden />
          <span>{text}</span>
        </AriaButton>
        <Popover className={styles.popover ?? ''} placement="bottom end">
          <Dialog aria-label="Sync details" className={styles.dialog ?? ''}>
            <SyncDetails />
          </Dialog>
        </Popover>
      </DialogTrigger>
      <Announcer text={text} isNews={tone !== 'calm' && text !== 'Syncing'} />
      {save === 'failed' && document && <NotSaved document={document} />}
    </>
  );
}

/**
 * While connected, a short sync stays unmentioned. After being offline, "Synced" has to wait
 * until everything has arrived, because someone may close the tab when they see it.
 */
function useIsLate(connection: ConnectionState, progress: PageState): boolean {
  const isOnline = connection === 'online';
  const [hasCaughtUp, setHasCaughtUp] = useState(isOnline);
  const next = isOnline && (hasCaughtUp || progress === 'synced');
  if (next !== hasCaughtUp) setHasCaughtUp(next);
  const isLasting = useLasting(progress === 'syncing', SHOW_SYNCING_AFTER_MS);
  return progress === 'syncing' && (isLasting || !next);
}

function useSaveState(document: OpenDocument | undefined): SaveState {
  return useSyncExternalStore(
    document?.subscribe ?? subscribeToNothing,
    document?.getSaveState ?? alwaysSaved,
  );
}
const subscribeToNothing = () => () => undefined;
const alwaysSaved = (): SaveState => 'saved';

/** Screen readers hear about trouble and about its end, not about every sync. */
function Announcer({ text, isNews }: { text: string; isNews: boolean }) {
  const [said, setSaid] = useState('');
  const next = isNews || (said !== '' && text !== 'Syncing') ? text : said;
  // The first state after opening the app is not news.
  const [first] = useState(text);
  if (next !== said && (said !== '' || text !== first)) setSaid(next);
  return (
    <span role="status" className={styles.announcer}>
      {said}
    </span>
  );
}

function NotSaved({ document }: { document: OpenDocument }) {
  const showNotice = useNotice();
  useWarnBeforeClosing();
  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(getPlainText(document.doc));
      showNotice({ text: 'Copied the note' });
    } catch {
      showNotice({ text: "The browser didn't allow copying. Select the text and copy it." });
    }
  };
  return <Button onPress={() => void copyText()}>Copy text</Button>;
}

/** Asks before the tab closes while the last edits exist only in memory. */
function useWarnBeforeClosing(): void {
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
}
