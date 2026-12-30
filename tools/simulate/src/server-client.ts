import { SYNC_PATH } from '@folio/protocol';
import { WebSocket as NodeWebSocket } from 'ws';

export const ORIGIN = 'http://localhost:8080';

export interface Person {
  cookie: string;
  workspaceId: string;
}

/** Talks to a running server the way a browser does, with a cookie and an origin. */
export class ServerClient {
  readonly getPort: () => number;

  constructor(getPort: () => number) {
    this.getPort = getPort;
  }

  async signIn(key: 'asha' | 'ben'): Promise<Person> {
    const response = await this.request('/api/development/sign-in', '', { key });
    const cookie = response.headers
      .getSetCookie()
      .map((value) => value.split(';')[0])
      .join('; ');
    const account = (await (await this.request('/api/account', cookie)).json()) as {
      workspaces: { id: string; kind: string }[];
    };
    const personal = account.workspaces.find(({ kind }) => kind === 'personal');
    if (!personal) throw new Error('There is no personal workspace.');
    return { cookie, workspaceId: personal.id };
  }

  request(path: string, cookie: string, body?: unknown): Promise<Response> {
    return this.fetch(path, cookie, {
      headers: { 'content-type': 'application/json' },
      ...(body !== undefined && { method: 'POST', body: JSON.stringify(body) }),
    });
  }

  fetch(path: string, cookie: string, init: RequestInit = {}): Promise<Response> {
    const headers = { ...(init.headers as Record<string, string>), cookie, origin: ORIGIN };
    return fetch(`http://127.0.0.1:${this.getPort()}${path}`, { ...init, headers });
  }

  openSocket(cookie: string): WebSocket {
    const url = `ws://127.0.0.1:${this.getPort()}${SYNC_PATH}`;
    return new NodeWebSocket(url, { origin: ORIGIN, headers: { cookie } }) as unknown as WebSocket;
  }
}
