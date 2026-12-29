import type { AddressInfo } from 'node:net';
import { createTestDatabase, type TestDatabase } from '@folio/db/testing';
import { createApp } from '@folio/server/app';
import { ORIGIN, ServerClient } from './server-client';

/** The app as the tests and the simulation run it, on any database. */
export function createTestApp(databaseUrl: string, port = 0): ReturnType<typeof createApp> {
  return createApp({
    host: '127.0.0.1',
    port,
    appOrigin: ORIGIN,
    databaseUrl,
    authSecret: 'test-secret-'.repeat(4),
    google: null,
    github: null,
    developmentSignIn: true,
    developmentPassword: null,
    push: null,
  });
}

export async function listen(app: ReturnType<typeof createApp>, port = 0): Promise<number> {
  await app.listen({ host: '127.0.0.1', port });
  return (app.server.address() as AddressInfo).port;
}

/** The real server on a database of its own. It can stop and come back on the same port. */
export class TestServer extends ServerClient {
  readonly database: TestDatabase;
  #app: ReturnType<typeof createApp> | null = null;
  #port = 0;

  private constructor(database: TestDatabase) {
    super(() => this.#port);
    this.database = database;
  }

  static async create(): Promise<TestServer> {
    const server = new TestServer(await createTestDatabase());
    await server.start();
    return server;
  }

  async start(): Promise<void> {
    this.#app = createTestApp(this.database.url, this.#port);
    this.#port = await listen(this.#app, this.#port);
  }

  async stop(): Promise<void> {
    await this.#app?.close();
    this.#app = null;
  }

  async drop(): Promise<void> {
    await this.stop();
    await this.database.drop();
  }
}
