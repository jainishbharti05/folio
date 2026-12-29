import { fork, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { ServerClient } from '../server-client';
import type { FromServer, ServerUsage, ToServer } from './messages';

export class ServerInProcess extends ServerClient {
  readonly #child: ChildProcess;

  private constructor(child: ChildProcess, port: number) {
    super(() => port);
    this.#child = child;
  }

  static async start(databaseUrl: string, redisUrl: string | null): Promise<ServerInProcess> {
    const child = fork(fileURLToPath(new URL('server-process.ts', import.meta.url)), [
      databaseUrl,
      ...(redisUrl ? [redisUrl] : []),
    ]);
    const message = await nextMessage(child);
    if (message.type !== 'listening') throw new Error('The server did not start.');
    return new ServerInProcess(child, message.port);
  }

  async getUsage(): Promise<ServerUsage> {
    const answer = nextMessage(this.#child);
    this.#tell('usage');
    const message = await answer;
    if (message.type !== 'usage') throw new Error('The server did not say what it used.');
    return message;
  }

  async stop(): Promise<void> {
    const exit = once(this.#child, 'exit');
    this.#tell('stop');
    await exit;
  }

  #tell(message: ToServer): void {
    this.#child.send(message);
  }
}

async function nextMessage(child: ChildProcess): Promise<FromServer> {
  const stopWaiting = new AbortController();
  const failed = once(child, 'exit', { signal: stopWaiting.signal }).then(() => {
    throw new Error('The server stopped by itself.');
  });
  try {
    return (await Promise.race([
      once(child, 'message', { signal: stopWaiting.signal }).then(
        ([message]) => message as unknown,
      ),
      failed,
    ])) as FromServer;
  } finally {
    failed.catch(() => undefined);
    stopWaiting.abort();
  }
}
