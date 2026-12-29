import { pushMessageSchema } from '@folio/protocol';
import { formatDue, type Viewer } from '../data/task-dates';

export interface NotificationText {
  title: string;
  text: string;
  /** A second notification with the same tag replaces the first. */
  tag: string;
  /** Where a click goes. */
  path: string;
}

/**
 * Browsers insist on a notification for every message, so one that this version of the app
 * doesn't understand is shown too, without details.
 */
export function describeMessage(data: unknown, viewer: Viewer): NotificationText {
  const parsed = pushMessageSchema.safeParse(data);
  if (!parsed.success) {
    return {
      title: 'Folio has a reminder for you',
      text: 'Open Folio to see it.',
      tag: 'unknown',
      path: '/reminders',
    };
  }
  const message = parsed.data;
  if (message.type === 'test') {
    return {
      title: 'Reminders work on this device',
      text: 'This is how they look.',
      tag: message.tag,
      path: '/reminders',
    };
  }
  const { body, tag, pageId, taskId, isInNote, dueAt, dueOn, isOverdue } = message;
  const due = dueAt
    ? { at: Date.parse(dueAt), zone: viewer.zone, allDay: false }
    : dueOn && { at: Date.parse(dueOn), zone: 'UTC', allDay: true };
  return {
    title: body || 'Untitled task',
    text: due ? `${isOverdue ? 'Was due' : 'Due'} ${inSentence(formatDue(due, viewer))}` : '',
    tag,
    path: isInNote ? `/notes/${pageId}?task=${taskId}` : `/tasks?task=${taskId}`,
  };
}

function inSentence(due: string): string {
  return due.replace(/^(Today|Tomorrow|Yesterday)/, (day) => day.toLowerCase());
}
