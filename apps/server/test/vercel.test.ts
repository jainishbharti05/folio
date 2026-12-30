import { SchedulesApiError, type CreateScheduleParams } from '@vercel/schedules';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { pino } from 'pino';
import { expect, test, vi } from 'vitest';
import { createBackground } from '../src/vercel/background';
import { planWakeUp } from '../src/vercel/wake-ups';
import { toNodeHandler } from '../src/vercel/web-handler';

const log = pino({ level: 'silent' });
const NOW = new Date('2027-01-08T10:00:30Z');

async function planned(next: string | null): Promise<CreateScheduleParams[]> {
  const created: CreateScheduleParams[] = [];
  await planWakeUp(next === null ? null : new Date(next), NOW, (schedule) =>
    Promise.resolve(created.push(schedule)),
  );
  return created;
}

test('the next run is planned for the first full minute after the reminder', async () => {
  expect(await planned('2027-01-08T12:15:20Z')).toEqual([
    {
      namespace: 'reminders',
      name: '2027-01-08T12-16',
      target: { topic: 'reminders' },
      expression: { type: 'single', at: '2027-01-08T12:16' },
    },
  ]);
  const [exact] = await planned('2027-01-08T12:15:00Z');
  expect(exact?.expression).toEqual({ type: 'single', at: '2027-01-08T12:15' });
});

test('a reminder that is late gets a run that is still to come', async () => {
  const [late] = await planned('2027-01-08T09:00:00Z');
  expect(late?.expression).toEqual({ type: 'single', at: '2027-01-08T10:02' });
});

test('nothing is planned without a reminder, or for one that a regular run comes before', async () => {
  expect(await planned(null)).toEqual([]);
  expect(await planned('2027-01-08T18:00:00Z')).toEqual([]);
});

test('a run that is planned already is no error, and anything else is', async () => {
  const failWith = (code: string) => () =>
    Promise.reject(new SchedulesApiError(400, 'No', { code }));
  await planWakeUp(NOW, NOW, failWith('schedule_already_exists'));
  await expect(planWakeUp(NOW, NOW, failWith('schedule_limit_exceeded'))).rejects.toThrow('No');
});

test('jobs repeat while someone is connected, and run once more after the last one left', async () => {
  const run = vi.fn(() => Promise.resolve());
  const planNext = vi.fn(() => Promise.resolve());
  const jobs = [{ name: 'job', everyMs: 5, run }];
  const { accompany } = createBackground({ jobs, planNext, log });
  const first = Promise.withResolvers<undefined>();
  const second = Promise.withResolvers<undefined>();
  const ends = [accompany(first.promise), accompany(second.promise)];

  await vi.waitFor(() => expect(run.mock.calls.length).toBeGreaterThan(2));
  first.resolve(undefined);
  await ends[0];
  expect(planNext).not.toHaveBeenCalled();
  const before = run.mock.calls.length;
  await vi.waitFor(() => expect(run.mock.calls.length).toBeGreaterThan(before));

  second.resolve(undefined);
  await ends[1];
  expect(planNext).toHaveBeenCalledOnce();
  const after = run.mock.calls.length;
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(run).toHaveBeenCalledTimes(after);
});

test('a job that fails holds up neither the others nor the plan', async () => {
  const run = vi.fn(() => Promise.resolve());
  const planNext = vi.fn(() => Promise.resolve());
  const broken = { name: 'broken', everyMs: 5, run: () => Promise.reject(new Error('No')) };
  const jobs = [broken, { name: 'job', everyMs: 5, run }];
  await createBackground({ jobs, planNext, log }).runOnce();
  expect(run).toHaveBeenCalledOnce();
  expect(planNext).toHaveBeenCalledOnce();
});

test('a web handler gets the request of Node with its headers and body', async () => {
  const handle = async (request: Request) =>
    new Response(`${request.method} ${request.headers.get('x-name')} ${await request.text()}`, {
      status: 202,
      headers: { 'x-answer': 'yes' },
    });
  const handler = toNodeHandler(handle);
  const server = createServer((request, response) => void handler(request, response));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const response = await fetch(`http://127.0.0.1:${port}/`, {
    method: 'POST',
    headers: { 'x-name': 'folio' },
    body: 'hello',
  });
  expect(response.status).toBe(202);
  expect(response.headers.get('x-answer')).toBe('yes');
  expect(await response.text()).toBe('POST folio hello');
  server.close();
});
