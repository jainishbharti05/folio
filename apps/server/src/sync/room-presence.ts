import {
  decodePresence,
  encodePresence,
  LIMITS,
  MalformedMessage,
  pointingSchema,
  type Person,
  type ServerMessage,
} from '@folio/protocol';
import type { RoomMember } from './room-member';

interface Present {
  member: RoomMember;
  person: Person;
  clock: number;
  /** Null for a tab that has just left. The others still have to hear about it. */
  state: object | null;
}

/** Everything that changes within this time goes out as one message. */
const SHARE_MS = 50;

/** Who has a page open and what they point at. It is only in memory and never stored. */
export class RoomPresence {
  readonly #pageId: string;
  readonly #members: ReadonlySet<RoomMember>;
  /** By the id of the tab's document in Yjs. */
  readonly #present = new Map<number, Present>();
  readonly #news = new Set<number>();
  #timer: NodeJS.Timeout | undefined;

  constructor(pageId: string, members: ReadonlySet<RoomMember>) {
    this.#pageId = pageId;
    this.#members = members;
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
    if (before && (before.person.id !== person.id || clock <= before.clock)) return;

    const pointing = entry.state === null ? null : pointingSchema.safeParse(entry.state);
    if (pointing && !pointing.success) throw new MalformedMessage('The presence makes no sense.');
    for (const [id, present] of this.#present) {
      if (present.member === member && id !== clientId) this.#remove(id, present);
    }
    const state = pointing && { ...pointing.data, user: person };
    this.#present.set(clientId, { member, person, clock, state });
    this.#shareSoon(clientId);
    if (!before?.state && this.#present.size > 1) {
      member.send(this.#describe(this.#present.keys()));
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
    const message = this.#describe(news);
    const authors = new Set(news.map((id) => this.#present.get(id)?.member));
    for (const member of this.#members) {
      if (authors.size > 1 || !authors.has(member)) member.send(message);
    }
    for (const id of news) if (this.#present.get(id)?.state === null) this.#present.delete(id);
  }

  #describe(clientIds: Iterable<number>): ServerMessage {
    const entries = Array.from(clientIds).flatMap((clientId) => {
      const present = this.#present.get(clientId);
      return present ? [{ clientId, clock: present.clock, state: present.state }] : [];
    });
    return { type: 'presence', pageId: this.#pageId, presence: encodePresence(entries) };
  }
}
