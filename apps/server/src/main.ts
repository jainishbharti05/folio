import { createApp } from './app';
import { loadConfig } from './config';

const config = loadConfig(process.env);
const app = createApp(config, {
  logger: { redact: ['req.headers.cookie', 'req.headers.authorization'] },
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void app.close());
}

await app.listen({ port: config.port, host: config.host });
