import type { Account } from '@folio/protocol';
import { useEffect, useState } from 'react';
import { fetchAccount } from '../data/api';
import {
  onAccountChangedElsewhere,
  readRememberedAccount,
  rememberAccount,
} from '../data/remembered-account';

export type Session =
  | { state: 'checking' }
  | { state: 'signed-out'; reachable: boolean }
  /** `expired` means the notes on this device open, but the server wants a new sign-in. */
  | { state: 'signed-in'; account: Account; expired: boolean };

/**
 * Starts from the account remembered on this device, so notes open at once and offline.
 * The server's answer, if there is one, corrects it afterwards.
 */
export function useSession(): Session {
  const [session, setSession] = useState<Session>(() => {
    const account = readRememberedAccount();
    return account ? { state: 'signed-in', account, expired: false } : { state: 'checking' };
  });

  useEffect(() => {
    let left = false;
    const check = async () => {
      const next = await askServer(readRememberedAccount());
      if (!left) setSession(next);
    };
    void check();
    return () => {
      left = true;
    };
  }, []);

  useEffect(() => onAccountChangedElsewhere(() => window.location.reload()), []);

  return session;
}

async function askServer(remembered: Account | null): Promise<Session> {
  try {
    const account = await fetchAccount();
    if (account) {
      rememberAccount(account);
      return { state: 'signed-in', account, expired: false };
    }
    return remembered
      ? { state: 'signed-in', account: remembered, expired: true }
      : { state: 'signed-out', reachable: true };
  } catch {
    return remembered
      ? { state: 'signed-in', account: remembered, expired: false }
      : { state: 'signed-out', reachable: false };
  }
}
