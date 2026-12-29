import { z } from 'zod';

const reminderSchema = z.object({
  type: z.literal('reminder'),
  /** The same for a repeated message, so the second one replaces the first on screen. */
  tag: z.string(),
  body: z.string(),
  pageId: z.string(),
  taskId: z.string(),
  isInNote: z.boolean(),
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

const base64Url = z.string().regex(/^[\w-]+=*$/);

/** A browser that wants to be reminded. The address and keys come from the browser itself. */
export const pushRegistrationSchema = z.object({
  endpoint: z.url().max(2000),
  p256dh: base64Url.max(200),
  auth: base64Url.max(100),
  /** Such as "Chrome on Mac", so people recognize it in the list. */
  label: z.string().trim().min(1).max(80),
});
export type PushRegistration = z.infer<typeof pushRegistrationSchema>;

export const pushDeviceSchema = z.object({
  id: z.uuid(),
  label: z.string(),
  /** When a message last got through. */
  lastSuccessAt: z.iso.datetime().nullable(),
});
export type PushDevice = z.infer<typeof pushDeviceSchema>;

export const pushSettingsSchema = z.object({
  /** Browsers need it to subscribe. Null if this server can't send reminders. */
  publicKey: z.string().nullable(),
  devices: z.array(pushDeviceSchema),
});
export type PushSettings = z.infer<typeof pushSettingsSchema>;

export const pushRegisteredSchema = z.object({ id: z.uuid() });

/** `gone` means that the browser no longer listens, and the device was removed. */
export const pushTestResultSchema = z.object({ result: z.enum(['sent', 'gone', 'failed']) });
export type PushTestResult = z.infer<typeof pushTestResultSchema>;
