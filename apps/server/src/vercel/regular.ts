import { handleSchedule } from '@vercel/schedules';
import { createWork, openPool } from './setup';
import { toNodeHandler } from './web-handler';

const work = createWork(openPool());

/** Runs every 6 hours. Cleans up, and plans the reminders of the hours that follow. */
export default toNodeHandler(handleSchedule(() => work.all.runOnce()));
