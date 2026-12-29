import {
  claimDeliveries,
  dispatchDueReminders,
  finishDelivery,
  type ClaimedDelivery,
  type Database,
  type DeliveryOutcome,
} from '@folio/db';
import type { PushMessage } from '@folio/protocol';
import type { Logger } from 'pino';
import type { PushResult, PushSender } from '../push/push-sender';

const SENT_AT_ONCE = 50;
const SECOND = 1000;
const MINUTE = 60 * SECOND;
/** After the first attempt and each of these, the delivery has failed. */
const RETRY_DELAYS_MS = [30 * SECOND, 2 * MINUTE, 10 * MINUTE, 60 * MINUTE];

type Sender = Pick<PushSender, 'send'>;

/** Sends every reminder whose time has come. Safe to run in several workers at once. */
export async function sendReminders(db: Database, sender: Sender, log: Logger): Promise<void> {
  while ((await dispatchDueReminders(db)) > 0);
  for (;;) {
    const deliveries = await claimDeliveries(db, SENT_AT_ONCE);
    if (deliveries.length === 0) return;
    await Promise.all(deliveries.map((delivery) => deliver(db, sender, log, delivery)));
  }
}

/** The push service is called outside any transaction, so a slow one holds no locks. */
async function deliver(
  db: Database,
  sender: Sender,
  log: Logger,
  delivery: ClaimedDelivery,
): Promise<void> {
  const { subscription, reminderId, attempts } = delivery;
  const outcome: DeliveryOutcome =
    attempts > RETRY_DELAYS_MS.length + 1
      ? { type: 'failed', error: 'The worker stopped during every attempt' }
      : toOutcome(
          await sender.send(subscription, JSON.stringify(toMessage(delivery)), {
            topic: reminderId.replaceAll('-', ''),
          }),
          attempts,
        );
  if (outcome.type === 'failed') {
    log.error({ deliveryId: delivery.id, reason: outcome.error }, 'A reminder was not delivered');
  }
  await finishDelivery(db, delivery, outcome);
}

function toMessage({ reminderId, generation, message }: ClaimedDelivery): PushMessage {
  const { dueAt, ...rest } = message;
  return {
    type: 'reminder',
    tag: `reminder-${reminderId}-${generation}`,
    ...rest,
    dueAt: dueAt?.toISOString() ?? null,
  };
}

function toOutcome(result: PushResult, attempts: number): DeliveryOutcome {
  if (result.type === 'refused') return { type: 'failed', error: result.error };
  if (result.type !== 'busy') return result;
  const delay = RETRY_DELAYS_MS[attempts - 1];
  if (delay === undefined) return { type: 'failed', error: result.error };
  return { type: 'retry', afterMs: Math.max(delay, result.retryAfterMs), error: result.error };
}
