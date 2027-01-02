/** Keeps what was loaded. Once that is old, it is still given at once, and loaded again behind it. */
export class Fresh<T> {
  private readonly load: () => Promise<T>;
  private readonly maxAgeMs: number;
  private readonly now: () => number;
  private last: { value: T; at: number } | null = null;
  private loading: Promise<T> | null = null;

  constructor(load: () => Promise<T>, maxAgeMs: number, now: () => number = Date.now) {
    this.load = load;
    this.maxAgeMs = maxAgeMs;
    this.now = now;
  }

  async get(): Promise<T> {
    if (!this.last) return this.reload();
    // If this fails, the old value is better than nothing.
    if (this.now() - this.last.at > this.maxAgeMs) this.reload().catch(() => undefined);
    return this.last.value;
  }

  private reload(): Promise<T> {
    this.loading ??= this.load()
      .then((value) => {
        this.last = { value, at: this.now() };
        return value;
      })
      .finally(() => {
        this.loading = null;
      });
    return this.loading;
  }
}
