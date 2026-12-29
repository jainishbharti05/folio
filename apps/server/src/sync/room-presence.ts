import {
  decodePresence,
  encodePresence,
  LIMITS,
  MalformedMessage,
  personSchema,
  pointingSchema,
  type Person,
  type ServerMessage,
} from '@folio/protocol';
import type { RoomMember } from './room-member';
import type { RoomNews } from './room-news';

interface Present {
  /** Null for a tab that is connected to another server. */
  member: RoomMember | null;
  personId: string;
  clock: number;
  /** Null for a tab that has just left. The others still have to hear about it. */
  state: object | null;
  /** When another server last said so. */
  heardAt: number;
}

/** Everything that changes within this time goes out as one message. */
const SHARE_MS = 50;
/** Servers repeat who is there every 10 seconds. One that is silent for longer is gone. */
const FORGET_SERVER_MS = 25_000;

const stateSchema = pointingSchema.extend({ user: personSchema }).nullable();

/** Who has a page open and what they point at. It is only in memory and never stored. */
export class RoomPresence {
  readonly #pageId: string;
  readonly #members: ReadonlySet<RoomMember>;
  readonly #tellServers: (news: RoomNews) => void;
  /** By the id of the tab's document in Yjs. */
  readonly #present = new Map<number, Present>();
  readonly #news = new Set<number>();
  #timer: NodeJS.Timeout | undefined;

  constructor(
    pageId: string,
    members: ReadonlySet<RoomMember>,
    tellServers: (news: RoomNews) => void = () => undefined,
  ) {
    this.#pageId = pageId;
    this.#members = members;
    this.#tellServers = tellServers;
  }

  /** Someone who speaks for the first time gets to know who is here already. */
  show(member: RoomMember, person: Person, presence: Uint8Array): void {
    if (presence.length > LIMITS.presenceBytes) return;
    const [entry, ...others] = decodePresence(presence);
    if (!entry || others.length > 0) throw new MalformedMessage('A tab speaks for itself only.');
    const { clientId, clock } = entry;
    const before = this.#present.get(clientId);
    // The same tab may be back while its old connection still looks alive. Nobody else can have
    // its id.
    if (before && (before.personId !== person.id || clock <= before.clock)) return;

    const pointing = entry.state === null ? null : pointingSchema.safeParse(entry.state);
    if (pointing && !pointing.success) throw new MalformedMessage('The presence makes no sense.');
    for (const [id, present] of this.#present) {
      if (present.member === member && id !== clientId) this.#remove(id, present);
    }
    const state = pointing && { ...pointing.data, user: person };
    this.#present.set(clientId, { member, personId: person.id, clock, state, heardAt: 0 });
    this.#shareSoon(clientId);
    if (!before?.state && this.#present.size > 1) {
      const presence = this.#describe(this.#present.keys());
      member.send({ type: 'presence', pageId: this.#pageId, presence });
    }
  }

  /** From another server, which checked it already. */
  hear(presence: Uint8Array): void {
    for (const { clientId, clock, state } of decodePresence(presence)) {
      const before = this.#present.get(clientId);
      const parsed = stateSchema.safeParse(state);
      if (!parsed.success || (before && clock < before.clock)) continue;
      const isRepeated = before?.clock === clock && (before.state === null) === (state === null);
      if (before && isRepeated) {
        before.heardAt = Date.now();
        continue;
      }
      // Without this, a tab that nobody here has seen would be announced as gone.
      if (!before && !parsed.data) continue;
      // The same clock without a state means that the tab left the server it was on.
      if (before?.member && before.clock === clock) continue;
      const personId = parsed.data?.user.id ?? before?.personId ?? '';
      const heard = { member: null, personId, clock, state: parsed.data, heardAt: Date.now() };
      this.#present.set(clientId, heard);
      this.#shareSoon(clientId);
    }
  }

  /** Tells other servers who is here. */
  introduce(): void {
    const mine = [...this.#present].filter(([, { member, state }]) => member && state);
    if (mine.length === 0) return;
    this.#tellServers({ type: 'presence', presence: this.#describe(mine.map(([id]) => id)) });
  }

  /** Runs regularly. Also lets go of the people on a server that stopped without a word. */
  refresh(): void {
    this.introduce();
    const forgetBefore = Date.now() - FORGET_SERVER_MS;
    for (const [id, present] of this.#present) {
      if (!present.member && present.heardAt < forgetBefore) this.#remove(id, present);
    }
  }

  leave(member: RoomMember): void {
    for (const [id, present] of this.#present) {
      if (present.member === member) this.#remove(id, present);
    }
  }

  /** Keeps the clock, so the tab's next message counts as newer when it comes back. */
  #remove(clientId: number, present: Present): void {
    if (present.state === null) return;
    this.#present.set(clientId, { ...present, state: null });
    this.#shareSoon(clientId);
  }

  #shareSoon(clientId: number): void {
    this.#news.add(clientId);
    if (this.#timer) return;
    this.#timer = setTimeout(() => this.#share(), SHARE_MS);
  }

  /**
   * Everyone gets the same bytes, because with many people here, writing them for each one takes
   * most of the time. A tab ignores what the message says about itself.
   */
  #share(): void {
    this.#timer = undefined;
    const news = [...this.#news];
    this.#news.clear();
    const presence = this.#describe(news);
    const message: ServerMessage = { type: 'presence', pageId: this.#pageId, presence };
    const mine = news.filter((id) => this.#present.get(id)?.member);
    if (mine.length > 0) {
      this.#tellServers({ type: 'presence', presence: this.#describe(mine) });
    }
    const authors = new Set(news.map((id) => this.#present.get(id)?.member));
    for (const member of this.#members) {
      if (authors.size > 1 || !authors.has(member)) member.send(message);
    }
    for (const id of news) if (this.#present.get(id)?.state === null) this.#present.delete(id);
  }

  #describe(clientIds: Iterable<number>): Uint8Array {
    const entries = Array.from(clientIds).flatMap((clientId) => {
      const present = this.#present.get(clientId);
      return present ? [{ clientId, clock: present.clock, state: present.state }] : [];
    });
    return encodePresence(entries);
  }
}
