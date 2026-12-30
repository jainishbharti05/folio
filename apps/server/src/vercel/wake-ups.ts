import { Schedules, SchedulesApiError, type CreateScheduleParams } from '@vercel/schedules';

/** `tools/vercel/build.ts` connects this topic to the function in `wake.ts`. */
export const WAKE_TOPIC = 'reminders';

const MINUTE_MS = 60_000;
/** The regular run comes every 6 hours, up to 15 minutes late, and plans what is after that. */
const HORIZON_MS = 7 * 60 * MINUTE_MS;

type CreateSchedule = (schedule: CreateScheduleParams) => Promise<unknown>;

/**
 * Plans one run for the time of the next reminder. The free plan allows 500 of these a month,
 * so there is at most one per minute of the clock, and none that a regular run covers.
 */
export async function planWakeUp(
  next: Date | null,
  now = new Date(),
  create: CreateSchedule = (schedule) => Schedules.create(schedule),
): Promise<void> {
  if (!next || next.getTime() > now.getTime() + HORIZON_MS) return;
  // A schedule needs a full minute that is still to come.
  const earliest = Math.max(next.getTime(), now.getTime() + MINUTE_MS);
  const at = new Date(Math.ceil(earliest / MINUTE_MS) * MINUTE_MS).toISOString().slice(0, 16);
  try {
    await create({
      namespace: 'reminders',
      name: at.replace(':', '-'),
      target: { topic: WAKE_TOPIC },
      expression: { type: 'single', at },
    });
  } catch (error) {
    const isPlanned =
      error instanceof SchedulesApiError && error.code === 'schedule_already_exists';
    if (!isPlanned) throw error;
  }
}
