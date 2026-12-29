import { z } from 'zod';

const registrationSchema = z.object({ id: z.string(), endpoint: z.string() });
/** What this browser was registered as when it last turned reminders on. */
export type KnownRegistration = z.infer<typeof registrationSchema>;

export type Repair = 'nothing' | 'register' | 'forget';

/**
 * Browsers replace their push address now and then, and people remove a device from another one.
 * Both leave this browser and the server with different ideas. This runs at every start.
 */
export function chooseRepair(
  known: KnownRegistration | null,
  endpoint: string | null,
  listedIds: readonly string[],
): Repair {
  if (!known) return endpoint ? 'forget' : 'nothing';
  if (endpoint !== known.endpoint) return 'register';
  return listedIds.includes(known.id) ? 'nothing' : 'forget';
}

const STORAGE_KEY = 'folio-push';

export function readKnown(): KnownRegistration | null {
  try {
    return registrationSchema.parse(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? ''));
  } catch {
    return null;
  }
}

export function saveKnown(known: KnownRegistration | null): void {
  if (known) localStorage.setItem(STORAGE_KEY, JSON.stringify(known));
  else localStorage.removeItem(STORAGE_KEY);
}
