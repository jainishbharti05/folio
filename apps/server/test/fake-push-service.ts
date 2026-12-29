import { createECDH, randomBytes } from 'node:crypto';
import { createServer, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface Answer {
  status: number;
  headers?: Record<string, string>;
}

/** Stands in for the push service of a browser. It keeps the headers of what it was sent. */
export class FakePushService {
  answer: Answer | 'nothing' = { status: 201 };
  received: IncomingHttpHeaders[] = [];
  readonly #server = createServer((request, response) => {
    this.received.push(request.headers);
    request.resume();
    if (this.answer !== 'nothing')
      response.writeHead(this.answer.status, this.answer.headers).end();
  });

  async start(): Promise<void> {
    await new Promise<void>((resolve) => this.#server.listen(0, '127.0.0.1', resolve));
  }

  get origin(): string {
    return `http://127.0.0.1:${(this.#server.address() as AddressInfo).port}`;
  }

  stop(): void {
    this.#server.closeAllConnections();
    this.#server.close();
  }
}

/** Keys as a browser makes them. */
export function deviceKeys(): { p256dh: string; auth: string } {
  return {
    p256dh: createECDH('prime256v1').generateKeys().toString('base64url'),
    auth: randomBytes(16).toString('base64url'),
  };
}
