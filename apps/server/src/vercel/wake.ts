import { handleCallback } from '@vercel/queue';
import { createWork, openPool } from './setup';
import { toNodeHandler } from './web-handler';

const work = createWork(openPool());

/** Runs when a reminder is due. Which one doesn't matter: every run sends all that are. */
export default toNodeHandler(handleCallback(() => work.prompt.runOnce()));
