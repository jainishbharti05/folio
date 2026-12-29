import { recoverEdits } from './document-rows';
import type { JournalStorage } from './edit-journal';
import { LocalStore } from './local-store';

/** Opens what this account has here, with the edits that a closing tab could not store. */
export async function openLocalStore(
  userId: string,
  journalStorage: JournalStorage,
): Promise<LocalStore> {
  const store = await LocalStore.open(userId, journalStorage);
  await recoverEdits(store);
  return store;
}
