import type { NewUpdate, StoredDocument, StoredPart } from '@folio/db';
import { summarize, type PageSummary } from '@folio/document';
import { LIMITS, type Person, type RejectReason } from '@folio/protocol';
import * as Y from 'yjs';
import type { RoomMember } from './room-member';
import type { RoomNews } from './room-news';
import { RoomPresence } from './room-presence';

/** What a room needs from the database. */
export interface RoomStorage {
  /** What is missing next to `known`. Null if the page is gone. */
  load: (pageId: string, known?: StoredPart) => Promise<StoredDocument | null>;
  /** Returns the ids of the new rows. */
  append: (pageId: string, updates: NewUpdate[], schemaVersion: number) => Promise<string[]>;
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
 * told it is safe, before Postgres has it. Another server can have a room for the same page.
 */
export class Room {
  readonly pageId: string;
  readonly #storage: RoomStorage;
  readonly #doc = new Y.Doc();
  readonly #members = new Set<RoomMember>();
  readonly #presence: RoomPresence;
  readonly #tellServers: (news: RoomNews) => void;
  /** The rows in Postgres that are in the document. */
  readonly #rowIds: Set<string>;
  #generation: string;
  #schemaVersion: number;
  /** At least the size of the document. Measured again when it nears the limit. */
  #bytes = 0;
  #waiting: Edit[] = [];
  #storing: Promise<void> | null = null;
  #batchTimer: NodeJS.Timeout | undefined;
  #summaryTimer: NodeJS.Timeout | undefined;

  constructor(
    pageId: string,
    stored: StoredDocument,
    storage: RoomStorage,
    tellServers: (news: RoomNews) => void = () => undefined,
  ) {
    this.pageId = pageId;
    this.#storage = storage;
    this.#tellServers = tellServers;
    this.#presence = new RoomPresence(pageId, this.#members, tellServers);
    this.#schemaVersion = stored.schemaVersion;
    this.#rowIds = new Set(stored.rowIds);
    this.#generation = stored.generation;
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

  /** Another server has this page open too. */
  hear(news: RoomNews): void {
    switch (news.type) {
      case 'update':
        if (news.rowIds.every((id) => this.#rowIds.has(id))) return;
        for (const id of news.rowIds) this.#rowIds.add(id);
        this.#raiseSchemaVersion(news.schemaVersion);
        this.#takeStored([news.update]);
        return;
      case 'presence':
        this.#presence.hear(news.presence);
        return;
      case 'who':
        this.#presence.introduce();
    }
  }

  /**
   * News between servers can get lost. This compares what is here with what is stored, by the
   * ids of the rows. Not by the highest id: a lower one can be committed later.
   * Returns how many updates were missing.
   */
  async catchUp(): Promise<number> {
    this.#presence.refresh();
    const known = { generation: this.#generation, rowIds: [...this.#rowIds] };
    const missing = await this.#storage.load(this.pageId, known);
    if (!missing) return 0;
    const { generation, rowIds, schemaVersion, updates } = missing;
    this.#generation = generation;
    // Rows that were compacted since. Ids that came in while this was loading stay.
    const stored = new Set(rowIds);
    for (const id of known.rowIds) if (!stored.has(id)) this.#rowIds.delete(id);
    for (const id of rowIds) this.#rowIds.add(id);
    this.#raiseSchemaVersion(schemaVersion);
    const hasNews = this.#takeStored(updates);
    // The other server wrote its summary without what was stored here, and the other way round.
    if (hasNews) this.#saveSummarySoon();
    return hasNews ? updates.length : 0;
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
      // `settle` may have been faster. What is left then is stored when it is done.
      if (!this.#storing && this.#waiting.length > 0) void this.#store();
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
    let rowIds: string[];
    try {
      rowIds = await this.#storage.append(this.pageId, batch, needed);
    } catch {
      // The storage logs it. Nobody was told that these edits are safe.
      for (const { member } of batch) member.reconnect();
      return;
    }
    for (const id of rowIds) this.#rowIds.add(id);
    this.#raiseSchemaVersion(needed);
    const update = this.#share(batch);
    if (update) this.#tellServers({ type: 'update', rowIds, schemaVersion: needed, update });
    this.#saveSummarySoon();
  }

  /** Puts in what another server stored, and passes on what is new. False if nothing is. */
  #takeStored(updates: readonly Uint8Array[]): boolean {
    const { pageId } = this;
    let hasNews = false;
    const passOn = (update: Uint8Array) => {
      hasNews = true;
      this.#bytes += update.length;
      for (const member of this.#members) member.send({ type: 'update', pageId, update });
    };
    // Yjs reports only what changed the document, which for a snapshot is usually nothing.
    this.#doc.on('update', passOn);
    this.#doc.transact(() => {
      for (const update of updates) Y.applyUpdate(this.#doc, update);
    });
    this.#doc.off('update', passOn);
    return hasNews;
  }

  /** Everyone gets one message with all that is new to them, however many people typed. */
  #share(batch: Edit[]): Uint8Array | null {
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
    return all;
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

  #saveSummarySoon(): void {
    this.#summaryTimer ??= setTimeout(() => void this.#saveSummary(), SUMMARY_DELAY_MS);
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
