import { changeImage, listUnsentImages, readImage, type ImageKey } from '../image-rows';
import type { LocalStore } from '../local-store';
import { SignedOut, type ServerApi } from './server-api';

interface ImageUploadsOptions {
  store: LocalStore;
  api: ServerApi;
  /** What is unsent or refused is different now. */
  onChange: () => void;
  onSignedOut: (error: SignedOut) => void;
}

const FIRST_RETRY_MS = 2_000;
const LONGEST_RETRY_MS = 60_000;

/**
 * Uploads images one after the other while there is a connection. It has retries of its own,
 * because text has to go on syncing while the place for images is down.
 */
export class ImageUploads {
  readonly #options: ImageUploadsOptions;
  readonly #refused = new Set<string>();
  #isStarted = false;
  #isRunning = false;
  #runAgain = false;
  #failures = 0;
  #retryTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(options: ImageUploadsOptions) {
    this.#options = options;
  }

  /** The server can be reached. What it refused before is tried once more. */
  start(): void {
    if (!this.#isStarted) this.#refused.clear();
    this.#isStarted = true;
    this.send();
  }

  stop(): void {
    this.#isStarted = false;
    this.#failures = 0;
    clearTimeout(this.#retryTimer);
  }

  /** There may be something to upload. */
  send(): void {
    if (!this.#isStarted) return;
    if (this.#isRunning) {
      this.#runAgain = true;
      return;
    }
    clearTimeout(this.#retryTimer);
    this.#isRunning = true;
    this.#runAgain = false;
    void this.#run()
      .then(() => (this.#failures = 0))
      .catch((error: unknown) => this.#failed(error))
      .finally(() => {
        this.#isRunning = false;
        if (this.#runAgain) this.send();
      });
  }

  /** The server doesn't take an image of this page. It stays on this device. */
  hasRefused(pageId: string): boolean {
    return [...this.#refused].some((name) => name.startsWith(`${pageId}/`));
  }

  async #run(): Promise<void> {
    while (this.#isStarted) {
      const unsent = await listUnsentImages(this.#options.store);
      const next = unsent.find((key) => !this.#refused.has(nameOf(key)));
      if (!next) return;
      await this.#upload(next);
      this.#options.onChange();
    }
  }

  async #upload(key: ImageKey): Promise<void> {
    const { store, api } = this.#options;
    const image = await readImage(store, key);
    if (!image) return;
    if ((await api.uploadImage(key, image)) === 'refused') {
      this.#refused.add(nameOf(key));
      return;
    }
    // From now on this device has what everyone gets: smaller, and without where it was taken.
    const converted = await api.downloadImage(key);
    if (!converted) throw new Error('The server lost an image that it had just stored.');
    await changeImage(store, key, ({ pageId, id, seenAt }) => ({
      pageId,
      id,
      seenAt,
      ...converted,
    }));
  }

  #failed(error: unknown): void {
    if (error instanceof SignedOut) {
      this.#options.onSignedOut(error);
      return;
    }
    if (!this.#isStarted) return;
    const wait = Math.min(LONGEST_RETRY_MS, FIRST_RETRY_MS * 2 ** this.#failures);
    this.#failures += 1;
    this.#retryTimer = setTimeout(() => this.send(), wait);
  }
}

function nameOf({ pageId, id }: ImageKey): string {
  return `${pageId}/${id}`;
}
