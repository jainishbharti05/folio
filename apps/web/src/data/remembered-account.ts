import { accountSchema, type Account } from '@folio/protocol';

const STORAGE_KEY = 'folio-account';

/** The last account on this browser, so the app opens with its notes without a connection. */
export function readRememberedAccount(): Account | null {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (!stored) return null;
  try {
    return accountSchema.parse(JSON.parse(stored));
  } catch {
    return null;
  }
}

export function rememberAccount(account: Account): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(account));
}

export function forgetAccount(): void {
  localStorage.removeItem(STORAGE_KEY);
}

/** Runs when another tab signs in or out. */
export function onAccountChangedElsewhere(listener: () => void): () => void {
  const handle = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) listener();
  };
  window.addEventListener('storage', handle);
  return () => window.removeEventListener('storage', handle);
}
