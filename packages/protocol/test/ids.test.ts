import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import {
  ID_CHARSET,
  newApprovalId,
  newClientMsgId,
  newDaemonId,
  newDeviceId,
  newItemId,
  newSessionId,
  randomId,
} from "../src/ids.ts";

const urlSafe = /^[A-Za-z0-9_-]+$/;

describe("ids (O.1 P18–P20)", () => {
  test("P18 newSessionId has s_ prefix, URL-safe charset, unique over 100k draws", () => {
    expect(newSessionId().startsWith("s_")).toBe(true);
    const seen = new Set<string>();
    for (let i = 0; i < 100_000; i++) {
      const id = newSessionId();
      expect(urlSafe.test(id)).toBe(true);
      seen.add(id);
    }
    expect(seen.size).toBe(100_000);
  });

  test("P19 item, approval, device and daemon ids carry their prefixes and sizes", () => {
    expect(newItemId().startsWith("i_")).toBe(true);
    expect(newItemId().slice(2).length).toBe(16);
    expect(newApprovalId().startsWith("a_")).toBe(true);
    expect(newApprovalId().slice(2).length).toBe(16);
    expect(newDeviceId().startsWith("d_")).toBe(true);
    expect(newDeviceId().slice(2).length).toBe(16);
    expect(newDaemonId().startsWith("d_")).toBe(true);
    expect(newDaemonId().slice(2).length).toBe(12);
  });

  test("alphabet is URL-safe and mixed-case with digits and separators", () => {
    expect(ID_CHARSET.length).toBe(64);
    expect(/[a-z]/.test(ID_CHARSET)).toBe(true);
    expect(/[A-Z]/.test(ID_CHARSET)).toBe(true);
    expect(/[0-9]/.test(ID_CHARSET)).toBe(true);
    expect(ID_CHARSET.includes("-")).toBe(true);
    expect(ID_CHARSET.includes("_")).toBe(true);
  });

  test("P19 generated ids only use the URL-safe alphabet", () => {
    for (let i = 0; i < 2000; i++) {
      const id = newItemId().slice(2);
      expect(id.length).toBe(16);
      for (const ch of id) {
        expect(ID_CHARSET.includes(ch)).toBe(true);
      }
    }
  });

  test("P20 clientMsgId is unique, URL-safe and prefixed", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 10_000; i++) {
      const id = newClientMsgId();
      expect(id.startsWith("cm_")).toBe(true);
      expect(id.slice(3).length).toBe(20);
      expect(urlSafe.test(id)).toBe(true);
      seen.add(id);
    }
    expect(seen.size).toBe(10_000);
  });

  test("randomId honours custom length and rejects invalid lengths", () => {
    expect(randomId(8).length).toBe(8);
    expect(randomId(32).length).toBe(32);
    expect(() => randomId(0)).toThrow(RangeError);
    expect(() => randomId(-1)).toThrow(RangeError);
    expect(() => randomId(1.5)).toThrow(RangeError);
  });

  test("ids are independent of each other (no shared counter/state)", () => {
    const a = newSessionId();
    const b = newSessionId();
    expect(a).not.toBe(b);
  });

  test("property: arbitrary valid length always yields that many alphabet chars", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 64 }), (len) => {
        const id = randomId(len);
        expect(id.length).toBe(len);
        expect(urlSafe.test(id)).toBe(true);
      }),
      { numRuns: 200 },
    );
  });
});
