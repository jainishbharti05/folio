import { z } from 'zod';

const reminderSchema = z.object({
  type: z.literal('reminder'),
  /** The same for a repeated message, so the second one replaces the first on screen. */
  tag: z.string(),
  body: z.string(),
  pageId: z.string(),
  taskId: z.string(),
  /** One of the two: an instant, or a day such as 2027-01-08. */
  dueAt: z.iso.datetime().nullable(),
  dueOn: z.iso.date().nullable(),
  isOverdue: z.boolean(),
});

/** What the server sends to a device through the push service of its browser. */
export const pushMessageSchema = z.discriminatedUnion('type', [
  reminderSchema,
  z.object({ type: z.literal('test'), tag: z.string() }),
]);
export type PushMessage = z.infer<typeof pushMessageSchema>;
