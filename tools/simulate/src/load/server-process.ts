import { createTestApp, listen } from '../test-server';
import type { FromServer, ToServer } from './messages';

/** The server alone in a process, so its CPU time and memory can be told from the clients'. */
const app = createTestApp(process.argv[2] ?? '');
const tell = (message: FromServer) => process.send?.(message);

process.on('message', (message: ToServer) => {
  if (message === 'stop') {
    void app.close().then(() => process.disconnect());
    return;
  }
  const { user, system } = process.cpuUsage();
  tell({
    type: 'usage',
    cpuSeconds: (user + system) / 1_000_000,
    peakMemoryMb: process.resourceUsage().maxRSS / 1024,
  });
});

tell({ type: 'listening', port: await listen(app) });
