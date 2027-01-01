// Bounded in-memory replay ring for daemon events (last N seqs).
// Spec: docs/COCKPIT_PLAN.md O.2 U33–U40 / §6.5.
export interface RingEntry<T> {
  seq: number;
  value: T;
}

export class RingBuffer<T> {
  readonly capacity: number;
  private readonly seqs: Array<number | undefined>;
  private readonly values: Array<T | undefined>;
  private start = 0;
  private count = 0;

  constructor(capacity: number) {
    if (!Number.isInteger(capacity) || capacity <= 0) {
      throw new RangeError(`invalid ring capacity: ${capacity}`);
    }
    this.capacity = capacity;
    this.seqs = new Array<number | undefined>(capacity);
    this.values = new Array<T | undefined>(capacity);
  }

  get size(): number {
    return this.count;
  }

  push(seq: number, value: T): void {
    if (!Number.isInteger(seq) || seq <= 0) {
      throw new RangeError(`invalid seq: ${seq}`);
    }
    const newest = this.newestSeq();
    if (newest !== null && seq !== newest + 1) {
      throw new RangeError(`non-contiguous seq: expected ${newest + 1}, got ${seq}`);
    }
    if (this.count === this.capacity) {
      this.seqs[this.start] = seq;
      this.values[this.start] = value;
      this.start = (this.start + 1) % this.capacity;
      return;
    }
    const idx = (this.start + this.count) % this.capacity;
    this.seqs[idx] = seq;
    this.values[idx] = value;
    this.count++;
  }

  oldestSeq(): number | null {
    if (this.count === 0) return null;
    return this.seqs[this.start] ?? null;
  }

  newestSeq(): number | null {
    if (this.count === 0) return null;
    const idx = (this.start + this.count - 1) % this.capacity;
    return this.seqs[idx] ?? null;
  }

  /** Entries with seq strictly greater than `lastSeq`, in seq order. */
  since(lastSeq: number): Array<RingEntry<T>> {
    const out: Array<RingEntry<T>> = [];
    for (let i = 0; i < this.count; i++) {
      const idx = (this.start + i) % this.capacity;
      const seq = this.seqs[idx];
      if (seq !== undefined && seq > lastSeq) {
        out.push({ seq, value: this.values[idx] as T });
      }
    }
    return out;
  }

  /** True when `lastSeq` is older than the oldest buffered event (client needs resync). */
  isGap(lastSeq: number): boolean {
    const oldest = this.oldestSeq();
    if (oldest === null) return false;
    return lastSeq < oldest - 1;
  }

  clear(): void {
    this.start = 0;
    this.count = 0;
    this.seqs.fill(undefined);
    this.values.fill(undefined);
  }
}
