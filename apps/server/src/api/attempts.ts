const MINUTE_MS = 60_000;

/** Counts what went wrong per address, so that nobody can try out secrets one after the other. */
export class Attempts {
  readonly #allowed: number;
  readonly #failures = new Map<string, number>();
  #minute = 0;

  constructor(allowedPerMinute: number) {
    this.#allowed = allowedPerMinute;
  }

  areUsedUp(address: string): boolean {
    this.#startMinute();
    return (this.#failures.get(address) ?? 0) >= this.#allowed;
  }

  failed(address: string): void {
    this.#startMinute();
    this.#failures.set(address, (this.#failures.get(address) ?? 0) + 1);
  }

  #startMinute(): void {
    const minute = Math.floor(performance.now() / MINUTE_MS);
    if (minute === this.#minute) return;
    this.#minute = minute;
    this.#failures.clear();
  }
}
