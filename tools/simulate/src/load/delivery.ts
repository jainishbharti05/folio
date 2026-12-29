import type { Activity, Edit, OfflinePeriod, Receipt } from './messages';

export interface Delivery {
  edits: number;
  /** Edits that some client never received. */
  lost: number;
  /** Per edit: milliseconds until the last connected client had it. */
  toEveryone: number[];
  /** Milliseconds from the last edit or reconnect until the last client had everything. */
  settledAfter: number;
}

/**
 * A client counts for an edit if neither it nor the author was offline between the edit and its
 * arrival. Being offline is meant to delay an edit, so that says nothing about the server.
 */
export function measureDelivery({ authors, edits, receipts, offline }: Activity): Delivery {
  const byRoute = groupBy(receipts, ({ client, author }) => `${client}/${author}`);
  const periods = groupBy(offline, ({ client }) => client);
  const clientOf = new Map(authors.map(({ client, author }) => [author, client]));
  const wasOffline = (client: number | undefined, from: number, to: number) =>
    client !== undefined &&
    (periods.get(client) ?? []).some((period) => period.from < to && period.to > from);

  const toEveryone: number[] = [];
  let lost = 0;
  let lastArrival = 0;
  for (const edit of edits) {
    let slowest: number | null = null;
    let isLost = false;
    for (const { client, author } of authors) {
      if (author === edit.author) continue;
      const arrival = findArrival(byRoute.get(`${client}/${edit.author}`) ?? [], edit);
      if (arrival === null) {
        isLost = true;
        continue;
      }
      lastArrival = Math.max(lastArrival, arrival);
      const isDelayed =
        wasOffline(client, edit.at, arrival) ||
        wasOffline(clientOf.get(edit.author), edit.at, arrival);
      if (!isDelayed) slowest = Math.max(slowest ?? 0, arrival - edit.at);
    }
    if (isLost) lost += 1;
    if (slowest !== null) toEveryone.push(slowest);
  }

  const lastChange = Math.max(...edits.map(({ at }) => at), ...offline.map(({ to }) => to));
  return {
    edits: edits.length,
    lost,
    toEveryone: toEveryone.sort((a, b) => a - b),
    settledAfter: Math.max(0, lastArrival - lastChange),
  };
}

/** Receipts of one author by one client have rising clocks, so the first that fits is it. */
function findArrival(receipts: Receipt[], edit: Edit): number | null {
  let low = 0;
  let high = receipts.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((receipts[middle]?.clock ?? 0) >= edit.clock) high = middle;
    else low = middle + 1;
  }
  return receipts[low]?.at ?? null;
}

/** Values must be sorted. Null if there are none. */
export function percentile(sorted: number[], share: number): number | null {
  return sorted[Math.max(0, Math.ceil(sorted.length * share) - 1)] ?? null;
}

export function mergeActivity(parts: Activity[]): Activity {
  return {
    authors: parts.flatMap(({ authors }) => authors),
    edits: parts.flatMap(({ edits }) => edits),
    receipts: parts.flatMap(({ receipts }) => receipts),
    offline: parts.flatMap((part): OfflinePeriod[] => part.offline),
    threadLoads: parts.flatMap(({ threadLoads }) => threadLoads),
    bytesReceived: parts.reduce((sum, { bytesReceived }) => sum + bytesReceived, 0),
    bytesSent: parts.reduce((sum, { bytesSent }) => sum + bytesSent, 0),
  };
}

function groupBy<Item, Key>(items: Item[], getKey: (item: Item) => Key): Map<Key, Item[]> {
  const groups = new Map<Key, Item[]>();
  for (const item of items) {
    const group = groups.get(getKey(item));
    if (group) group.push(item);
    else groups.set(getKey(item), [item]);
  }
  return groups;
}
