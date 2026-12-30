import { ONE_SERVER, type Bus } from './bus';
import { Room, type RoomStorage } from './room';
import type { RoomMember } from './room-member';
import { decodeRoomNews, encodeRoomNews, type RoomNews } from './room-news';

interface OpenRoom {
  room: Room;
  stopListening: () => void;
}

/** Someone who reloads the page finds the room still there. */
const DEFAULT_IDLE_MS = 30_000;

/** The pages that are in memory on this server. */
export class Rooms {
  readonly #storage: RoomStorage;
  readonly #bus: Bus;
  readonly #idleMs: number;
  /** Promises, so people who open a page at the same moment share one load and one room. */
  readonly #rooms = new Map<string, Promise<OpenRoom | null>>();
  readonly #idle = new Map<string, NodeJS.Timeout>();

  constructor(storage: RoomStorage, bus: Bus = ONE_SERVER, idleMs = DEFAULT_IDLE_MS) {
    this.#storage = storage;
    this.#bus = bus;
    this.#idleMs = idleMs;
  }

  /** Null if there is no such page. */
  async open(pageId: string): Promise<Room | null> {
    this.#keep(pageId);
    const isOpen = this.#rooms.has(pageId);
    const opening = this.#rooms.get(pageId) ?? this.#load(pageId);
    this.#rooms.set(pageId, opening);
    try {
      const open = await opening;
      if (!open) {
        this.#rooms.delete(pageId);
        return null;
      }
      // Nobody was here to notice if news from other servers got lost meanwhile.
      if (isOpen && this.#bus.hasOthers && !open.room.hasMembers()) await open.room.catchUp();
      // Without a member the room has to go again, unless the caller joins now.
      this.#closeWhenIdle(open);
      return open.room;
    } catch (error) {
      this.#rooms.delete(pageId);
      throw error;
    }
  }

  leave(room: Room, member: RoomMember): void {
    room.leave(member);
    void this.#rooms.get(room.pageId)?.then((open) => {
      if (open?.room === room) this.#closeWhenIdle(open);
    });
  }

  /** Gets what other servers stored and this one didn't hear of. Returns how much that was. */
  async catchUp(): Promise<number> {
    const counts = await Promise.all(
      Array.from(this.#rooms.values(), async (opening) => {
        const open = await opening.catch(() => null);
        return open ? open.room.catchUp() : 0;
      }),
    );
    return counts.reduce((sum, count) => sum + count, 0);
  }

  /** Stores what is still on its way in the rooms that everyone has left. */
  async settleEmpty(): Promise<void> {
    await Promise.all(
      Array.from(this.#rooms.values(), async (opening) => {
        const open = await opening.catch(() => null);
        if (open && !open.room.hasMembers()) await open.room.settle();
      }),
    );
  }

  /** Stores everything that is still on its way. */
  async close(): Promise<void> {
    for (const timer of this.#idle.values()) clearTimeout(timer);
    await Promise.all(
      Array.from(this.#rooms.values(), async (opening) => {
        const open = await opening.catch(() => null);
        await open?.room.settle();
        open?.stopListening();
      }),
    );
    this.#rooms.clear();
  }

  /** Listens before it loads, so an edit from another server can't fall in between. */
  async #load(pageId: string): Promise<OpenRoom | null> {
    const channel = `page:${pageId}`;
    let room: Room | null = null;
    const early: RoomNews[] = [];
    const stopListening = await this.#bus.subscribe(channel, (message) => {
      const news = decodeRoomNews(message);
      if (!news) return;
      if (room) room.hear(news);
      else early.push(news);
    });
    try {
      const stored = await this.#storage.load(pageId);
      if (stored) {
        const tellServers = (news: RoomNews) => this.#bus.publish(channel, encodeRoomNews(news));
        room = new Room(pageId, stored, this.#storage, tellServers);
        for (const news of early) room.hear(news);
        tellServers({ type: 'who' });
        return { room, stopListening };
      }
    } catch (error) {
      stopListening();
      throw error;
    }
    stopListening();
    return null;
  }

  #keep(pageId: string): void {
    clearTimeout(this.#idle.get(pageId));
    this.#idle.delete(pageId);
  }

  #closeWhenIdle(open: OpenRoom): void {
    const { pageId } = open.room;
    this.#keep(pageId);
    this.#idle.set(
      pageId,
      setTimeout(() => void this.#closeIfIdle(open), this.#idleMs),
    );
  }

  async #closeIfIdle({ room, stopListening }: OpenRoom): Promise<void> {
    if (room.hasMembers()) return;
    await room.settle();
    // Someone may have come in while the last edits were stored.
    if (room.hasMembers()) return;
    this.#rooms.delete(room.pageId);
    stopListening();
  }
}
