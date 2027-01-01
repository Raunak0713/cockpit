import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import { RingBuffer } from "../../src/util/ring.ts";

describe("ring buffer (O.2 U33–U40)", () => {
  test("rejects invalid capacity and invalid seq", () => {
    expect(() => new RingBuffer(0)).toThrow(RangeError);
    expect(() => new RingBuffer(-2)).toThrow(RangeError);
    expect(() => new RingBuffer(1.5)).toThrow(RangeError);
    const ring = new RingBuffer<string>(3);
    expect(() => ring.push(0, "x")).toThrow(RangeError);
    expect(() => ring.push(-1, "x")).toThrow(RangeError);
    expect(() => ring.push(1.5, "x")).toThrow(RangeError);
  });

  test("U33 push and read preserves order under capacity", () => {
    const ring = new RingBuffer<string>(5);
    ring.push(1, "a");
    ring.push(2, "b");
    ring.push(3, "c");
    expect(ring.size).toBe(3);
    expect(ring.since(0)).toEqual([
      { seq: 1, value: "a" },
      { seq: 2, value: "b" },
      { seq: 3, value: "c" },
    ]);
  });

  test("rejects non-contiguous seq pushes", () => {
    const ring = new RingBuffer<string>(5);
    ring.push(10, "a");
    expect(() => ring.push(12, "b")).toThrow(RangeError);
    expect(() => ring.push(10, "b")).toThrow(RangeError);
    ring.push(11, "b");
    expect(ring.newestSeq()).toBe(11);
  });

  test("U34 drop-oldest when exceeding capacity; size capped", () => {
    const ring = new RingBuffer<string>(3);
    for (let seq = 1; seq <= 5; seq++) ring.push(seq, `v${seq}`);
    expect(ring.size).toBe(3);
    expect(ring.oldestSeq()).toBe(3);
    expect(ring.newestSeq()).toBe(5);
    expect(ring.since(0).map((e) => e.value)).toEqual(["v3", "v4", "v5"]);
  });

  test("U35 since(seq) returns the exact exclusive suffix", () => {
    const ring = new RingBuffer<string>(5);
    for (let seq = 1; seq <= 5; seq++) ring.push(seq, `v${seq}`);
    expect(ring.since(0).length).toBe(5);
    expect(ring.since(2).map((e) => e.seq)).toEqual([3, 4, 5]);
    expect(ring.since(4).map((e) => e.seq)).toEqual([5]);
    expect(ring.since(5)).toEqual([]);
    expect(ring.since(99)).toEqual([]);
    expect(ring.since(-10).length).toBe(5);
  });

  test("U36 oldestSeq/newestSeq are correct when empty and full", () => {
    const ring = new RingBuffer<number>(2);
    expect(ring.oldestSeq()).toBeNull();
    expect(ring.newestSeq()).toBeNull();
    expect(ring.isGap(0)).toBe(false);
    ring.push(5, 1);
    ring.push(6, 2);
    expect(ring.oldestSeq()).toBe(5);
    expect(ring.newestSeq()).toBe(6);
    expect(ring.isGap(4)).toBe(false);
    expect(ring.isGap(3)).toBe(true);
    expect(ring.isGap(5)).toBe(false);
    expect(ring.isGap(6)).toBe(false);
  });

  test("U37 wrap-around correctness after many pushes", () => {
    const ring = new RingBuffer<number>(4);
    for (let seq = 1; seq <= 100; seq++) ring.push(seq, seq * 10);
    expect(ring.size).toBe(4);
    expect(ring.oldestSeq()).toBe(97);
    expect(ring.newestSeq()).toBe(100);
    expect(ring.since(96)).toEqual([
      { seq: 97, value: 970 },
      { seq: 98, value: 980 },
      { seq: 99, value: 990 },
      { seq: 100, value: 1000 },
    ]);
    expect(ring.since(98)).toEqual([
      { seq: 99, value: 990 },
      { seq: 100, value: 1000 },
    ]);
  });

  test("U38 clear resets size, bounds and entries", () => {
    const ring = new RingBuffer<string>(3);
    ring.push(1, "a");
    ring.push(2, "b");
    ring.clear();
    expect(ring.size).toBe(0);
    expect(ring.oldestSeq()).toBeNull();
    expect(ring.newestSeq()).toBeNull();
    expect(ring.since(0)).toEqual([]);
    ring.push(50, "z");
    expect(ring.oldestSeq()).toBe(50);
    expect(ring.since(49)).toEqual([{ seq: 50, value: "z" }]);
  });

  test("U39 property: seqs stay contiguous from oldest to newest after any push sequence", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 20 }),
        fc.integer({ min: 1, max: 200 }),
        (capacity, total) => {
          const ring = new RingBuffer<number>(capacity);
          for (let seq = 1; seq <= total; seq++) ring.push(seq, seq);
          const expectedSize = Math.min(capacity, total);
          expect(ring.size).toBe(expectedSize);
          const all = ring.since(0);
          expect(all.length).toBe(expectedSize);
          expect(all[0]?.seq).toBe(total - expectedSize + 1);
          expect(all[all.length - 1]?.seq).toBe(total);
          for (let i = 1; i < all.length; i++) {
            expect(all[i]?.seq).toBe((all[i - 1]?.seq ?? 0) + 1);
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  test("U40 memory bound: 5,000-entry ring stays bounded over 100k pushes", () => {
    const ring = new RingBuffer<number>(5000);
    for (let seq = 1; seq <= 100_000; seq++) ring.push(seq, seq);
    expect(ring.size).toBe(5000);
    expect(ring.oldestSeq()).toBe(95_001);
    expect(ring.newestSeq()).toBe(100_000);
    const suffix = ring.since(99_998);
    expect(suffix.map((e) => e.seq)).toEqual([99_999, 100_000]);
  });
});
