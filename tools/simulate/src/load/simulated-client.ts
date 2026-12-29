import { setTimeout as wait } from 'node:timers/promises';
import { listUnsentPages } from '@folio/sync-client';
import * as Y from 'yjs';
import { Device, type Screen } from '../device';
import type { Person } from '../server-client';
import { digest } from './digest';
import { now, type Edit, type OfflinePeriod, type Receipt } from './messages';
import type { MeteredServerClient } from './metered-server-client';
import { Typist } from './typist';

const KEYSTROKES_PER_SECOND = 4;
const ONLINE_SECONDS = { from: 3, to: 10 };
const OFFLINE_SECONDS = { from: 2, to: 8 };

/** One device that types into the page and notes when it gets the edits of the others. */
export class SimulatedClient {
  readonly client: number;
  readonly edits: Edit[] = [];
  readonly receipts: Receipt[] = [];
  readonly offline: OfflinePeriod[] = [];
  readonly #device: Device;
  readonly #screen: Screen;
  readonly #clocks = new Map<number, number>();

  private constructor(client: number, device: Device, screen: Screen) {
    this.client = client;
    this.#device = device;
    this.#screen = screen;
    const { doc } = screen.document;
    this.#noteClocks();
    doc.on('update', () => this.#noteClocks());
  }

  static async join(
    server: MeteredServerClient,
    person: Person,
    pageId: string,
    client: number,
  ): Promise<SimulatedClient> {
    const device = await Device.create(server, person);
    const simulated = new SimulatedClient(client, device, await device.open(pageId));
    while (device.sync.getPageState(pageId) !== 'synced') await wait(20);
    return simulated;
  }

  get author(): number {
    return this.#screen.document.doc.clientID;
  }

  async type(seconds: number, losesConnection: boolean): Promise<void> {
    const end = now() + seconds * 1000;
    await Promise.all([this.#typeUntil(end), losesConnection && this.#comeAndGoUntil(end)]);
  }

  digest(): string {
    return digest(this.#screen.document.doc);
  }

  async countUnsent(): Promise<number> {
    return (await listUnsentPages(this.#device.store)).length;
  }

  async leave(): Promise<void> {
    await this.#screen.close();
    this.#device.close();
  }

  async #typeUntil(end: number): Promise<void> {
    const typist = new Typist(this.#screen.document.doc, Math.random);
    typist.startBlock();
    while (now() < end) {
      // Between half and one and a half times the usual pause, so clients don't fall in step.
      await wait((1000 / KEYSTROKES_PER_SECOND) * (0.5 + Math.random()));
      typist.typeOnce();
    }
    // Only insertions have a clock. Ending with one proves that all before it arrived too.
    typist.typeLetter();
  }

  async #comeAndGoUntil(end: number): Promise<void> {
    for (;;) {
      await wait(secondsWithin(ONLINE_SECONDS));
      const from = now();
      if (from >= end) return;
      this.#device.sync.setNetwork(false);
      await wait(Math.min(secondsWithin(OFFLINE_SECONDS), end - from));
      this.#device.sync.setNetwork(true);
      this.offline.push({ client: this.client, from, to: now() });
    }
  }

  #noteClocks(): void {
    const at = now();
    const { doc } = this.#screen.document;
    for (const [author, clock] of Y.decodeStateVector(Y.encodeStateVector(doc))) {
      if (clock === this.#clocks.get(author)) continue;
      this.#clocks.set(author, clock);
      if (author === doc.clientID) this.edits.push({ author, clock, at });
      else this.receipts.push({ client: this.client, author, clock, at });
    }
  }
}

function secondsWithin({ from, to }: { from: number; to: number }): number {
  return (from + Math.random() * (to - from)) * 1000;
}
