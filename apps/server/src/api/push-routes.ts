import { listSubscriptions, removeSubscription, saveSubscription, type Database } from '@folio/db';
import {
  pushRegistrationSchema,
  type PushMessage,
  type PushSettings,
  type PushTestResult,
} from '@folio/protocol';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { PushSender } from '../push/push-sender';
import { requireUser } from './access';

interface PushRoutesOptions {
  db: Database;
  publicKey: string | null;
  sender: PushSender | null;
}

const paramsSchema = z.object({ id: z.uuid() });
const TEST_MESSAGE: PushMessage = { type: 'test', tag: 'test' };

/** Which devices of a person get reminders. The worker sends the reminders themselves. */
export function registerPushRoutes(
  app: FastifyInstance,
  { db, publicKey, sender }: PushRoutesOptions,
): void {
  const config = { access: 'signed-in' as const };

  app.get('/api/push', { config }, async (request): Promise<PushSettings> => {
    const devices = await listSubscriptions(db, requireUser(request).id);
    return {
      publicKey,
      devices: devices.map(({ id, label, lastSuccessAt }) => ({
        id,
        label,
        lastSuccessAt: lastSuccessAt?.toISOString() ?? null,
      })),
    };
  });

  app.post('/api/push/devices', { config }, async (request, reply) => {
    const device = pushRegistrationSchema.safeParse(request.body);
    if (!device.success || !sender?.accepts(device.data.endpoint)) {
      return reply.code(400).send({ error: 'This browser has no push service we know.' });
    }
    return { id: await saveSubscription(db, requireUser(request).id, device.data) };
  });

  app.post('/api/push/devices/:id/remove', { config }, async (request, reply) => {
    const params = paramsSchema.safeParse(request.params);
    if (!params.success) return reply.code(404).send({ error: 'No such device.' });
    await removeSubscription(db, requireUser(request).id, params.data.id);
    return {};
  });

  app.post('/api/push/devices/:id/test', { config }, async (request, reply) => {
    const userId = requireUser(request).id;
    const params = paramsSchema.safeParse(request.params);
    const devices = await listSubscriptions(db, userId);
    const device = devices.find(({ id }) => id === params.data?.id);
    if (!device || !sender) return reply.code(404).send({ error: 'No such device.' });

    const result = await sender.send(device, JSON.stringify(TEST_MESSAGE), { topic: 'test' });
    if (result.type === 'gone') await removeSubscription(db, userId, device.id);
    else if (result.type !== 'sent') request.log.warn({ result }, 'A test message failed');
    const answer: PushTestResult = {
      result: result.type === 'sent' || result.type === 'gone' ? result.type : 'failed',
    };
    return answer;
  });
}
