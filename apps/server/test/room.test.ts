import { SCHEMA_VERSION } from '@folio/document';
import type { ServerMessage } from '@folio/protocol';
import { beforeEach, expect, test, vi } from 'vitest';
import * as Y from 'yjs';
import { Room, type RoomStorage } from '../src/sync/room';
import type { RoomMember } from '../src/sync/room-member';
import type { RoomNews } from '../src/sync/room-news';

const PAGE = '3f0c1f6e-3c1e-4b7a-9d3a-0a2c5b1f7e10';
const EMPTY = { schemaVersion: 1, generation: '0', rowIds: [], updates: [] };

let storage: {
  load: ReturnType<typeof vi.fn<RoomStorage['load']>>;
  append: ReturnType<typeof vi.fn<RoomStorage['append']>>;
  saveSummary: RoomStorage['saveSummary'];
};
beforeEach(() => {
  storage = {
    load: vi.fn<RoomStorage['load']>().mockResolvedValue(null),
    append: vi.fn<RoomStorage['append']>().mockResolvedValue(['1']),
    saveSummary: () => Promise.resolve(),
  };
});

function createMember(schemaVersion = SCHEMA_VERSION) {
  const received: ServerMessage[] = [];
  return {
    schemaVersion,
    received,
    send: (message: ServerMessage) => void received.push(message),
    reconnect: vi.fn(),
    leftBehind: vi.fn(),
  } satisfies RoomMember & { received: ServerMessage[] };
}

function write(text: string): Uint8Array {
  const doc = new Y.Doc();
  doc.getText('t').insert(0, text);
  return Y.encodeStateAsUpdate(doc);
}

const edit = (member: RoomMember, seq: number, update: Uint8Array) => ({
  member,
  authorId: 'someone',
  seq,
  update,
});
const nothing = new Uint8Array();

test('an edit is stored before anyone hears of it', async () => {
  const { promise, resolve: finishStoring } = Promise.withResolvers<string[]>();
  storage.append.mockReturnValue(promise);
  const room = new Room(PAGE, EMPTY, storage);
  const [author, reader] = [createMember(), createMember()];
  room.join(author, nothing);
  room.join(reader, nothing);

  const update = write('hello');
  expect(room.submit(edit(author, 1, update))).toBeNull();
  await vi.waitFor(() => expect(storage.append).toHaveBeenCalledOnce());
  expect(author.received).toEqual([]);
  expect(reader.received).toEqual([]);

  finishStoring(['1']);
  await room.settle();
  expect(author.received).toEqual([{ type: 'ack', pageId: PAGE, seq: 1 }]);
  expect(reader.received).toEqual([{ type: 'update', pageId: PAGE, update }]);
});

test('edits of several people at once reach everyone in one message, without their own', async () => {
  const room = new Room(PAGE, EMPTY, storage);
  const [asha, ben, reader] = [createMember(), createMember(), createMember()];
  for (const member of [asha, ben, reader]) room.join(member, nothing);
  const [fromAsha, fromBen] = [write('a'), write('b')];
  room.submit(edit(asha, 1, fromAsha));
  room.submit(edit(ben, 1, fromBen));
  await room.settle();

  const ack = { type: 'ack', pageId: PAGE, seq: 1 };
  expect(asha.received).toEqual([ack, { type: 'update', pageId: PAGE, update: fromBen }]);
  expect(ben.received).toEqual([ack, { type: 'update', pageId: PAGE, update: fromAsha }]);
  expect(reader.received).toEqual([
    { type: 'update', pageId: PAGE, update: Y.mergeUpdates([fromAsha, fromBen]) },
  ]);
});

test('someone who joins while an edit is being stored still gets it', async () => {
  const { promise, resolve: finishStoring } = Promise.withResolvers<string[]>();
  storage.append.mockReturnValue(promise);
  const room = new Room(PAGE, EMPTY, storage);
  const [author, late] = [createMember(), createMember()];
  room.join(author, nothing);
  room.submit(edit(author, 1, write('hello')));
  await vi.waitFor(() => expect(storage.append).toHaveBeenCalledOnce());

  const doc = new Y.Doc();
  Y.applyUpdate(doc, room.join(late, nothing).update);
  finishStoring(['1']);
  await room.settle();
  for (const message of late.received) {
    if (message.type === 'update') Y.applyUpdate(doc, message.update);
  }
  expect(doc.getText('t').toJSON()).toBe('hello');
});

test('an edit that could not be stored is never confirmed or passed on', async () => {
  storage.append.mockRejectedValue(new Error('The database is down'));
  const room = new Room(PAGE, EMPTY, storage);
  const [author, reader] = [createMember(), createMember()];
  room.join(author, nothing);
  room.join(reader, nothing);
  room.submit(edit(author, 1, write('hello')));
  await room.settle();

  expect(author.received).toEqual([]);
  expect(author.reconnect).toHaveBeenCalledOnce();
  expect(reader.received).toEqual([]);
  expect(Y.encodeStateVector(new Y.Doc())).toEqual(room.join(reader, nothing).stateVector);
});

test('edits that arrive together share a transaction', async () => {
  const room = new Room(PAGE, EMPTY, storage);
  const author = createMember();
  room.join(author, nothing);
  for (const seq of [1, 2, 3]) room.submit(edit(author, seq, write(`${seq}`)));
  await room.settle();
  expect(storage.append).toHaveBeenCalledOnce();
  expect(author.received.map((message) => message.type)).toEqual(['ack', 'ack', 'ack']);
});

test('an edit from a newer app leaves older ones behind', async () => {
  const room = new Room(PAGE, EMPTY, storage);
  const [older, newer] = [createMember(1), createMember(2)];
  room.join(older, nothing);
  room.join(newer, nothing);
  room.submit(edit(newer, 1, write('a new kind of block')));
  await room.settle();
  expect(older.received).toEqual([]);
  expect(older.leftBehind).toHaveBeenCalledWith(PAGE);
  expect(room.submit(edit(older, 1, write('old')))).toBe('schema');
});

test('bytes that are not a Yjs update are refused', () => {
  const room = new Room(PAGE, EMPTY, storage);
  expect(room.submit(edit(createMember(), 1, Uint8Array.from([9, 9, 9])))).toBe('invalid');
});

test('what another server stored is taken in once, and passed on once', async () => {
  const told: RoomNews[] = [];
  const room = new Room(PAGE, EMPTY, storage, (news) => told.push(news));
  const [reader, update] = [createMember(), write('from there')];
  room.join(reader, nothing);
  room.hear({ type: 'update', rowIds: ['7'], schemaVersion: 1, update });
  room.hear({ type: 'update', rowIds: ['7'], schemaVersion: 1, update });
  storage.load.mockResolvedValue({ ...EMPTY, rowIds: ['7'], updates: [] });
  expect(await room.catchUp()).toBe(0);
  expect(storage.load).toHaveBeenCalledWith(PAGE, { generation: '0', rowIds: ['7'] });
  expect(reader.received).toEqual([{ type: 'update', pageId: PAGE, update }]);
  expect(told).toEqual([]);
});

test('catching up on a compacted page sends only what is new', async () => {
  const room = new Room(PAGE, EMPTY, storage);
  const reader = createMember();
  room.join(reader, nothing);
  const known = write('known');
  room.hear({ type: 'update', rowIds: ['7'], schemaVersion: 1, update: known });
  reader.received.length = 0;

  const compacted = { schemaVersion: 1, generation: '1', rowIds: [] };
  storage.load.mockResolvedValueOnce({ ...compacted, updates: [known] });
  expect(await room.catchUp()).toBe(0);
  expect(reader.received).toEqual([]);

  const missed = write('missed');
  const all = Y.mergeUpdates([known, missed]);
  storage.load.mockResolvedValueOnce({ ...compacted, generation: '2', updates: [all] });
  expect(await room.catchUp()).toBe(1);
  expect(reader.received).toHaveLength(1);
  expect(storage.load).toHaveBeenLastCalledWith(PAGE, { generation: '1', rowIds: [] });
});
