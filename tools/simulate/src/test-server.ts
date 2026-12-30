import type { AddressInfo } from 'node:net';
import { createTestDatabase, type TestDatabase } from '@folio/db/testing';
import { createApp } from '@folio/server/app';
import { ORIGIN, ServerClient } from './server-client';

/** SeaweedFS from compose.yaml, or anything else with the same address, bucket and keys. */
export const TEST_OBJECT_STORE = {
  endpoint: 'http://localhost:8333',
  bucket: 'folio',
  accessKey: 'folio',
  secretKey: 'folio-local-only',
};

/** The app as the tests and the simulation run it, on any database. */
export function createTestApp(
  databaseUrl: string,
  { port = 0, redisUrl = null }: { port?: number; redisUrl?: string | null } = {},
): ReturnType<typeof createApp> {
  return createApp({
    host: '127.0.0.1',
    port,
    trustProxy: false,
    appOrigin: ORIGIN,
    databaseUrl,
    redisUrl,
    objectStore: TEST_OBJECT_STORE,
    blobToken: null,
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

export const TEST_REDIS_URL = process.env['TEST_REDIS_URL'] ?? 'redis://localhost:6379';

/** The real server on a database of its own. It can stop and come back on the same port. */
export class TestServer extends ServerClient {
  readonly database: TestDatabase;
  #app: ReturnType<typeof createApp> | null = null;
  #port = 0;

  readonly #redisUrl: string | null;

  private constructor(database: TestDatabase, redisUrl: string | null) {
    super(() => this.#port);
    this.database = database;
    this.#redisUrl = redisUrl;
  }

  static async create(redisUrl: string | null = null): Promise<TestServer> {
    const server = new TestServer(await createTestDatabase(), redisUrl);
    await server.start();
    return server;
  }

  /** Another one on the same database. Redis connects the two. */
  static async createSecond(first: TestServer, redisUrl: string): Promise<TestServer> {
    const server = new TestServer(first.database, redisUrl);
    await server.start();
    return server;
  }

  async start(): Promise<void> {
    this.#app = createTestApp(this.database.url, { port: this.#port, redisUrl: this.#redisUrl });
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
