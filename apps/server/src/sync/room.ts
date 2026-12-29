import type { NewUpdate, StoredDocument } from '@folio/db';
import { summarize, type PageSummary } from '@folio/document';
import { LIMITS, type Person, type RejectReason } from '@folio/protocol';
import * as Y from 'yjs';
import type { RoomMember } from './room-member';
import { RoomPresence } from './room-presence';

/** What a room needs from the database. */
export interface RoomStorage {
  append: (pageId: string, updates: NewUpdate[], schemaVersion: number) => Promise<void>;
  saveSummary: (pageId: string, summary: PageSummary) => Promise<void>;
}

export interface Edit {
  member: RoomMember;
  authorId: string;
  seq: number;
  update: Uint8Array;
}

/** Edits that arrive within this time share one transaction. */
const BATCH_MS = 20;
const SUMMARY_DELAY_MS = 1_000;

/**
 * One page in memory while people have it open. Nobody sees an edit, and its author is not
 * told it is safe, before Postgres has it.
 */
export class Room {
  readonly pageId: string;
  readonly #storage: RoomStorage;
  readonly #doc = new Y.Doc();
  readonly #members = new Set<RoomMember>();
  readonly #presence: RoomPresence;
  #schemaVersion: number;
  /** At least the size of the document. Measured again when it nears the limit. */
  #bytes = 0;
  #waiting: Edit[] = [];
  #storing: Promise<void> | null = null;
  #batchTimer: NodeJS.Timeout | undefined;
  #summaryTimer: NodeJS.Timeout | undefined;

  constructor(pageId: string, stored: StoredDocument, storage: RoomStorage) {
    this.pageId = pageId;
    this.#storage = storage;
    this.#presence = new RoomPresence(pageId, this.#members);
    this.#schemaVersion = stored.schemaVersion;
    this.#doc.transact(() => {
      for (const update of stored.updates) {
        Y.applyUpdate(this.#doc, update);
        this.#bytes += update.length;
      }
    });
  }

  get schemaVersion(): number {
    return this.#schemaVersion;
  }

  hasMembers(): boolean {
    return this.#members.size > 0;
  }

  /**
   * Joining and reading the state happen in one step, so no edit falls between them.
   * `known` is the state vector of what the device has.
   */
  join(
    member: RoomMember,
    known: Uint8Array,
  ): {
    stateVector: Uint8Array;
    update: Uint8Array;
  } {
    const state = {
      stateVector: Y.encodeStateVector(this.#doc),
      update: Y.encodeStateAsUpdate(this.#doc, known.length > 0 ? known : undefined),
    };
    this.#members.add(member);
    return state;
  }

  leave(member: RoomMember): void {
    this.#members.delete(member);
    this.#presence.leave(member);
  }

  /** Shows the others what someone points at. */
  show(member: RoomMember, person: Person, presence: Uint8Array): void {
    this.#presence.show(member, person, presence);
  }

  /** The reason if the edit can't be taken. Otherwise an `ack` follows once it is stored. */
  submit(edit: Edit): RejectReason | null {
    if (edit.member.schemaVersion < this.#schemaVersion) return 'schema';
    if (!isReadable(edit.update)) return 'invalid';
    if (this.#wouldBeTooLarge(edit.update)) return 'too-large';
    this.#bytes += edit.update.length;
    this.#waiting.push(edit);
    this.#storeSoon();
    return null;
  }

  /** Waits until everything that arrived is stored. */
  async settle(): Promise<void> {
    clearTimeout(this.#batchTimer);
    this.#batchTimer = undefined;
    while (this.#storing || this.#waiting.length > 0) await (this.#storing ?? this.#store());
    if (this.#summaryTimer) await this.#saveSummary();
  }

  #wouldBeTooLarge({ length }: Uint8Array): boolean {
    if (this.#bytes + length <= LIMITS.documentBytes) return false;
    this.#bytes = Y.encodeStateAsUpdate(this.#doc).length;
    return this.#bytes + length > LIMITS.documentBytes;
  }

  #storeSoon(): void {
    if (this.#storing || this.#batchTimer) return;
    this.#batchTimer = setTimeout(() => {
      this.#batchTimer = undefined;
      void this.#store();
    }, BATCH_MS);
  }

  #store(): Promise<void> {
    const batch = this.#waiting;
    this.#waiting = [];
    this.#storing = this.#storeBatch(batch).finally(() => {
      this.#storing = null;
      if (this.#waiting.length > 0) this.#storeSoon();
    });
    return this.#storing;
  }

  async #storeBatch(batch: Edit[]): Promise<void> {
    const needed = Math.max(...batch.map((edit) => edit.member.schemaVersion));
    try {
      await this.#storage.append(this.pageId, batch, needed);
    } catch {
      // The storage logs it. Nobody was told that these edits are safe.
      for (const { member } of batch) member.reconnect();
      return;
    }
    this.#raiseSchemaVersion(needed);
    this.#share(batch);
    this.#summaryTimer ??= setTimeout(() => void this.#saveSummary(), SUMMARY_DELAY_MS);
  }

  /** Everyone gets one message with all that is new to them, however many people typed. */
  #share(batch: Edit[]): void {
    this.#doc.transact(() => {
      for (const { update } of batch) Y.applyUpdate(this.#doc, update);
    });
    for (const { member, seq } of batch) member.send({ type: 'ack', pageId: this.pageId, seq });

    const { pageId } = this;
    const authors = new Set(batch.map(({ member }) => member));
    const all = mergeUpdates(batch);
    for (const member of this.#members) {
      const news = authors.has(member)
        ? mergeUpdates(batch.filter((edit) => edit.member !== member))
        : all;
      if (news) member.send({ type: 'update', pageId, update: news });
    }
  }

  #raiseSchemaVersion(needed: number): void {
    if (needed <= this.#schemaVersion) return;
    this.#schemaVersion = needed;
    for (const member of this.#members) {
      if (member.schemaVersion >= needed) continue;
      this.leave(member);
      member.leftBehind(this.pageId);
    }
  }

  async #saveSummary(): Promise<void> {
    clearTimeout(this.#summaryTimer);
    this.#summaryTimer = undefined;
    // Only a copy for lists. If this fails, the next edit writes it again.
    await this.#storage.saveSummary(this.pageId, summarize(this.#doc)).catch(() => undefined);
  }
}

function mergeUpdates(batch: Edit[]): Uint8Array | null {
  const [first] = batch;
  if (!first) return null;
  return batch.length === 1 ? first.update : Y.mergeUpdates(batch.map(({ update }) => update));
}

function isReadable(update: Uint8Array): boolean {
  try {
    Y.decodeUpdate(update);
    return true;
  } catch {
    return false;
  }
}
