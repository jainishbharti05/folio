import type { FastifyRequest } from 'fastify';
import { withoutSecret } from './api/shared-note-routes';
import { createApp } from './app';
import { loadConfig } from './config';

const config = loadConfig(process.env);
const app = createApp(config, {
  trustProxy: config.trustProxy,
  logger: {
    redact: ['req.headers.cookie', 'req.headers.authorization'],
    serializers: {
      req: ({ method, url, ip }: FastifyRequest) => ({ method, url: withoutSecret(url), ip }),
    },
  },
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void app.close());
}

await app.listen({ port: config.port, host: config.host });
