import { changeImage, readImage, saveImage, type ImageFile, type ImageKey } from './image-rows';
import type { LocalStore } from './local-store';
import type { ServerApi } from './sync/server-api';

/**
 * `waiting` means that the server doesn't have the file: the device that added it still has to
 * upload it. `unreachable` means that this device has no copy and can't ask the server now.
 */
export type OpenImage = ImageFile | 'waiting' | 'unreachable';

const DAY_MS = 24 * 60 * 60 * 1_000;

/** The image files of all notes. They are stored here first and uploaded by the sync engine. */
export class Images {
  readonly #store: LocalStore;
  readonly #api: Pick<ServerApi, 'downloadImage'>;
  readonly #now: () => number;
  /** Two views of one image share a download. */
  readonly #downloads = new Map<string, Promise<OpenImage>>();

  constructor(store: LocalStore, api: Pick<ServerApi, 'downloadImage'>, now: () => number) {
    this.#store = store;
    this.#api = api;
    this.#now = now;
  }

  /** Call it before the block is inserted, so no note ever points at a file that is lost. */
  async add({ pageId, id }: ImageKey, { data, type }: ImageFile): Promise<void> {
    const seenAt = this.#now();
    await saveImage(this.#store, { pageId, id, data, type, seenAt, unsentIn: pageId });
    this.#store.publish({ type: 'image-added', pageId });
  }

  /** From this device if it is here, otherwise from the server. */
  async open(key: ImageKey): Promise<OpenImage> {
    const image = await readImage(this.#store, key);
    if (!image) return this.#download(key);
    const now = this.#now();
    if (now - image.seenAt > DAY_MS) {
      await changeImage(this.#store, key, (row) => ({ ...row, seenAt: now }));
    }
    return image;
  }

  /** For a block that was pasted into another note. False if the file can't be had now. */
  async copy(from: ImageKey, toPageId: string): Promise<boolean> {
    const to = { pageId: toPageId, id: from.id };
    if (await readImage(this.#store, to)) return true;
    const image = await this.open(from);
    if (typeof image === 'string') return false;
    await this.add(to, image);
    return true;
  }

  #download(key: ImageKey): Promise<OpenImage> {
    const name = `${key.pageId}/${key.id}`;
    const running = this.#downloads.get(name);
    if (running) return running;
    const download = this.#fetch(key).finally(() => this.#downloads.delete(name));
    this.#downloads.set(name, download);
    return download;
  }

  async #fetch(key: ImageKey): Promise<OpenImage> {
    let file: ImageFile | null;
    try {
      file = await this.#api.downloadImage(key);
    } catch {
      return 'unreachable';
    }
    if (!file) return 'waiting';
    // On a full device the image can still be shown.
    await saveImage(this.#store, { ...key, ...file, seenAt: this.#now() }).catch(() => undefined);
    return file;
  }
}
