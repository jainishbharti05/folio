import { performance } from 'node:perf_hooks';
import { parentPort, workerData } from 'node:worker_threads';
import type { ClientsJob, FromClients, ToClients } from './messages';
import { MeteredServerClient } from './metered-server-client';
import { SimulatedClient } from './simulated-client';

const job = workerData as ClientsJob;
const server = new MeteredServerClient(() => job.port);
const tell = (message: FromClients) => parentPort?.postMessage(message);

const clients = await Promise.all(
  job.clients.map((client) => {
    const person = job.people[client % job.people.length];
    if (!person) throw new Error('Nobody is there to type.');
    return SimulatedClient.join(server, person, job.pageId, client);
  }),
);

let load = 0;

async function handle(message: ToClients): Promise<void> {
  switch (message.type) {
    case 'type': {
      const start = performance.eventLoopUtilization();
      await Promise.all(
        clients.map((client) => client.type(job.seconds, client.client < job.offlineClients)),
      );
      load = performance.eventLoopUtilization(start).utilization;
      tell({ type: 'stopped' });
      return;
    }
    case 'compare': {
      const unsent = await Promise.all(clients.map((client) => client.countUnsent()));
      tell({
        type: 'digests',
        digests: clients.map((client) => client.digest()),
        unsent: unsent.reduce((sum, count) => sum + count, 0),
      });
      return;
    }
    case 'finish':
      tell({
        type: 'activity',
        activity: {
          authors: clients.map(({ client, author }) => ({ client, author })),
          edits: clients.flatMap(({ edits }) => edits),
          receipts: clients.flatMap(({ receipts }) => receipts),
          offline: clients.flatMap(({ offline }) => offline),
          threadLoads: [load],
          bytesReceived: server.bytesReceived,
          bytesSent: server.bytesSent,
        },
      });
      await Promise.all(clients.map((client) => client.leave()));
      parentPort?.close();
  }
}

parentPort?.on('message', (message: ToClients) => void handle(message));
tell({ type: 'ready' });
