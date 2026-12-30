import type { Logger } from 'pino';
import type { Job } from '../worker/jobs';
import { runRegularly } from '../worker/run-regularly';

interface BackgroundOptions {
  jobs: Job[];
  /** Plans the next run for when nobody is connected. */
  planNext: () => Promise<void>;
  log: Logger;
}

/**
 * Does the work of the worker inside functions. A function stands still while it has no
 * request, so jobs repeat only while someone is connected.
 */
export function createBackground({ jobs, planNext, log }: BackgroundOptions) {
  let connections = 0;
  let stopJobs: (() => Promise<void>)[] = [];

  const report = (job: string) => (error: unknown) =>
    log.error({ err: error, job }, 'A job failed and will run again');

  const runOnce = async (): Promise<void> => {
    for (const { name, run } of jobs) await run().catch(report(name));
    await planNext().catch(report('wake-up'));
  };

  /** Ends when the last work for this connection is done. */
  const accompany = async (closed: Promise<void>): Promise<void> => {
    connections += 1;
    if (connections === 1) {
      stopJobs = jobs.map(({ name, everyMs, run }) => runRegularly(run, everyMs, report(name)));
    }
    await closed.catch(report('connection'));
    connections -= 1;
    if (connections > 0) return;
    await Promise.all(stopJobs.splice(0).map((stop) => stop()));
    await runOnce();
  };

  return { runOnce, accompany };
}
