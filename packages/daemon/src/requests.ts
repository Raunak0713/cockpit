// Makes a repeated request safe: it gets the first result and does not act twice. Spec: PLAN.md 7.3.
import { CockpitError } from "./errors.ts";
import type { Store } from "./store.ts";

export type Once<T> =
  | { known: true; value: T }
  /** The daemon stopped, or something broke, after the work began. Nobody can tell if it was done. */
  | { known: false };

export class Requests {
  private readonly store: Store;
  private readonly now: () => number;
  /** Work that is still going on, for a repeat that comes in meanwhile. */
  private readonly running = new Map<string, Promise<unknown>>();

  constructor(store: Store, now: () => number = Date.now) {
    this.store = store;
    this.now = now;
  }

  /** `work` must return something that survives JSON. A `CockpitError` means it did nothing. */
  async once<T>(key: string, work: () => Promise<T>): Promise<Once<T>> {
    const running = this.running.get(key);
    if (running) return { known: true, value: (await running) as T };
    const before = this.store.rememberRequest(key, this.now());
    if (before?.state === "done") return { known: true, value: before.response as T };
    if (before) return { known: false };

    const going = this.act(key, work);
    this.running.set(key, going);
    try {
      return { known: true, value: await going };
    } finally {
      this.running.delete(key);
    }
  }

  private async act<T>(key: string, work: () => Promise<T>): Promise<T> {
    let value: T;
    try {
      value = await work();
    } catch (error) {
      // Nothing happened, so the same request may be tried again.
      if (error instanceof CockpitError) this.store.forgetRequest(key);
      throw error;
    }
    this.store.finishRequest(key, value);
    return value;
  }
}
