import type { StoredDocument } from '@folio/db';
import { Room, type RoomStorage } from './room';
import type { RoomMember } from './room-member';

export interface RoomsStorage extends RoomStorage {
  load: (pageId: string) => Promise<StoredDocument | null>;
}

/** Someone who reloads the page finds the room still there. */
const DEFAULT_IDLE_MS = 30_000;

/** The pages that are in memory on this server. */
export class Rooms {
  readonly #storage: RoomsStorage;
  readonly #idleMs: number;
  /** Promises, so people who open a page at the same moment share one load and one room. */
  readonly #rooms = new Map<string, Promise<Room | null>>();
  readonly #idle = new Map<string, NodeJS.Timeout>();

  constructor(storage: RoomsStorage, idleMs = DEFAULT_IDLE_MS) {
    this.#storage = storage;
    this.#idleMs = idleMs;
  }

  /** Null if there is no such page. */
  async open(pageId: string): Promise<Room | null> {
    this.#keep(pageId);
    const opening = this.#rooms.get(pageId) ?? this.#load(pageId);
    this.#rooms.set(pageId, opening);
    try {
      const room = await opening;
      if (!room) this.#rooms.delete(pageId);
      // Without a member the room has to go again, unless the caller joins now.
      else this.#closeWhenIdle(room);
      return room;
    } catch (error) {
      this.#rooms.delete(pageId);
      throw error;
    }
  }

  leave(room: Room, member: RoomMember): void {
    room.leave(member);
    this.#closeWhenIdle(room);
  }

  /** Stores everything that is still on its way. */
  async close(): Promise<void> {
    for (const timer of this.#idle.values()) clearTimeout(timer);
    await Promise.all(
      Array.from(this.#rooms.values(), async (opening) => {
        const room = await opening.catch(() => null);
        await room?.settle();
      }),
    );
    this.#rooms.clear();
  }

  async #load(pageId: string): Promise<Room | null> {
    const stored = await this.#storage.load(pageId);
    return stored && new Room(pageId, stored, this.#storage);
  }

  #keep(pageId: string): void {
    clearTimeout(this.#idle.get(pageId));
    this.#idle.delete(pageId);
  }

  #closeWhenIdle(room: Room): void {
    this.#keep(room.pageId);
    this.#idle.set(
      room.pageId,
      setTimeout(() => void this.#closeIfIdle(room), this.#idleMs),
    );
  }

  async #closeIfIdle(room: Room): Promise<void> {
    if (room.hasMembers()) return;
    await room.settle();
    // Someone may have come in while the last edits were stored.
    if (!room.hasMembers()) this.#rooms.delete(room.pageId);
  }
}
