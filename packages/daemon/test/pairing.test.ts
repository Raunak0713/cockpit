import { afterAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { Authenticator, addDevice } from "../src/auth.ts";
import type { CockpitError } from "../src/errors.ts";
import { MAX_WRONG, Pairings } from "../src/pairing.ts";
import { Store } from "../src/store.ts";
import { fakeClock } from "./helpers/clock.ts";
import { quietLog, tempFolders } from "./helpers/samples.ts";

const folders = tempFolders();
afterAll(folders.clean);

const WRONG = "forbidden: That code is wrong, or it has expired.";

function start() {
  const store = new Store({ path: join(folders.make(), "state.db"), log: quietLog().log });
  const clock = fakeClock();
  const removed: string[][] = [];
  const removeDevice = (...ids: string[]) => void removed.push(ids);
  const pairings = new Pairings({ store, ttlSeconds: 300, removeDevice, ...clock });
  /** Resolves with the device, or with the code and message of the error. */
  const ask = (
    secret: { token: string } | { code: string },
    name = "My iPhone",
    end?: AbortSignal,
    oldToken?: string,
  ) =>
    pairings
      .exchange(secret, { deviceName: name, ...(oldToken ? { oldToken } : {}) }, end)
      .catch((error: CockpitError) => `${error.code}: ${error.message}`);
  const askId = (id: string) => pairings.state(id)?.ask?.id ?? "nobody";
  return { store, clock, pairings, ask, askId, removed };
}

/** A code that is not this one. */
const other = (code: string) => (code === "000000" ? "000001" : "000000");

describe("a phone gets in", () => {
  test.each(["token", "code"] as const)("with the %s, after a yes", async (kind) => {
    const { store, clock, pairings, ask, askId } = start();
    clock.advance(1_000);
    const made = pairings.create();
    expect(made.expiresAt).toBe(301_000);
    expect(made.code).toMatch(/^\d{6}$/);
    expect(Buffer.from(made.token, "base64url")).toHaveLength(32);
    expect(pairings.state(made.id)).toEqual({ status: "open" });

    const waiting = ask(kind === "token" ? { token: made.token } : { code: made.code }, " Mine ");
    const asked = { id: askId(made.id), deviceName: "Mine" };
    expect(pairings.state(made.id)).toEqual({ status: "asking", ask: asked });
    expect(store.listAudit(9)).toEqual([]);

    pairings.answer(asked.id, true);
    const device = await waiting;
    if (typeof device === "string") throw new Error(device);
    expect(device.name).toBe("Mine");
    expect(new Authenticator(store).check(`Bearer ${device.token}`).id).toBe(device.id);
    expect(pairings.state(made.id)).toEqual({ status: "paired" });
    const entry = { at: 1_000, action: "device.paired", deviceId: device.id, detail: "Mine" };
    expect(store.listAudit(9)).toEqual([entry]);
    expect(clock.waiting()).toBe(0);
  });

  test("the code may be typed with a space or a dash", async () => {
    for (const mark of [" ", "-"]) {
      const { pairings, ask, askId } = start();
      const { id, code } = pairings.create();
      const waiting = ask({ code: `${code.slice(0, 3)}${mark}${code.slice(3)}` });
      pairings.answer(askId(id), true);
      expect(await waiting).toMatchObject({ name: "My iPhone" });
    }
  });
});

describe("a phone that pairs again", () => {
  const again = async (oldToken: (mine: string) => string, yes = true) => {
    const { store, pairings, ask, askId, removed } = start();
    const old = addDevice(store, "My iPhone", 1);
    addDevice(store, "My iPhone", 2);
    const { id, code } = pairings.create();
    const waiting = ask({ code }, "My iPhone", undefined, oldToken(old.token));
    expect(removed).toEqual([]);
    pairings.answer(askId(id), yes);
    return { old, removed, device: await waiting };
  };

  test("takes the place of its old entry, and of no other with the same name", async () => {
    const { old, removed, device } = await again((mine) => mine);
    if (typeof device === "string") throw new Error(device);
    expect(removed).toEqual([[old.id, device.id]]);
  });

  test("keeps its old entry when the person says no", async () => {
    expect(await again((mine) => mine, false)).toMatchObject({
      ...{ removed: [], device: "forbidden: Your Mac said no." },
    });
  });

  test("can't remove another phone without that phone's secret", async () => {
    for (const wrong of [(mine: string) => `${mine}x`, () => "d_unknown.x", () => "nonsense"]) {
      expect(await again(wrong)).toMatchObject({ removed: [], device: { name: "My iPhone" } });
    }
  });
});

describe("a phone stays out", () => {
  test("when the person says no, and the code is used up", async () => {
    const { store, pairings, ask, askId } = start();
    const { id, code } = pairings.create();
    const waiting = ask({ code });
    pairings.answer(askId(id), false);
    expect(await waiting).toBe("forbidden: Your Mac said no.");
    expect(pairings.state(id)).toEqual({ status: "cancelled" });
    expect(await ask({ code })).toBe(WRONG);
    expect(store.listAudit(9)).toEqual([]);
  });

  test("with a code that was used before", async () => {
    const { pairings, ask, askId } = start();
    const { id, code, token } = pairings.create();
    const first = ask({ code });
    pairings.answer(askId(id), true);
    await first;
    expect(await ask({ code })).toBe(WRONG);
    expect(await ask({ token })).toBe(WRONG);
  });

  test("once the time is over, also while the question is open", async () => {
    const { clock, pairings, ask, askId } = start();
    const { id, code } = pairings.create();
    clock.advance(299_999);
    const waiting = ask({ code });
    const question = askId(id);
    clock.advance(1);
    expect(await waiting).toBe(WRONG);
    expect(pairings.state(id)).toEqual({ status: "expired" });
    expect(await ask({ code })).toBe(WRONG);
    expect(() => pairings.answer(question, true)).toThrow("no longer waiting");
  });

  test("when nobody is pairing", async () => {
    const { pairings, ask } = start();
    expect(await ask({ code: "000000" })).toBe(WRONG);
    expect(() => pairings.answer("x", true)).toThrow("no longer waiting");
    expect(pairings.state("x")).toBeNull();
    pairings.cancel();
  });

  test("after five wrong tries, even with the right code", async () => {
    const { clock, pairings, ask } = start();
    const { id, code } = pairings.create();
    for (let i = 1; i < MAX_WRONG; i += 1) {
      expect(await ask(i === 1 ? { token: "x" } : { code: other(code) })).toBe(WRONG);
    }
    expect(MAX_WRONG).toBe(5);
    expect(pairings.state(id)).toEqual({ status: "open" });
    expect(await ask({ code: other(code) })).toBe(WRONG);
    expect(pairings.state(id)).toEqual({ status: "cancelled" });
    expect(await ask({ code })).toBe(WRONG);
    expect(clock.waiting()).toBe(0);
  });

  test("when a newer code takes the place of this one", async () => {
    const { clock, pairings, ask, askId } = start();
    const old = pairings.create();
    const waiting = ask({ token: old.token });
    const next = pairings.create();
    expect(await waiting).toBe(WRONG);
    expect(pairings.state(old.id)).toBeNull();
    expect(await ask({ token: old.token })).toBe(WRONG);
    expect(clock.waiting()).toBe(1);
    const second = ask({ token: next.token });
    pairings.answer(askId(next.id), true);
    expect(await second).toMatchObject({ name: "My iPhone" });
  });
});

describe("two phones, one code", () => {
  test("only the first one is asked about", async () => {
    const { pairings, ask, askId } = start();
    const { id, code } = pairings.create();
    const first = ask({ code }, "First");
    expect(await ask({ code }, "Second")).toBe("conflict: Another phone is being paired.");
    expect(pairings.state(id)?.ask?.deviceName).toBe("First");
    pairings.answer(askId(id), true);
    expect(await first).toMatchObject({ name: "First" });
  });

  test("a yes for a phone that hung up never lets in the next one", async () => {
    const { store, pairings, ask, askId } = start();
    const { id, code } = pairings.create();
    const line = new AbortController();
    const first = ask({ code }, "First", line.signal);
    const question = askId(id);
    line.abort();
    expect(await first).toBe("conflict: That phone is no longer waiting.");
    expect(pairings.state(id)).toEqual({ status: "open" });

    const second = ask({ code }, "Second");
    expect(() => pairings.answer(question, true)).toThrow("no longer waiting");
    expect(store.listAudit(9)).toEqual([]);
    pairings.answer(askId(id), true);
    expect(await second).toMatchObject({ name: "Second" });
  });

  test("hanging up after the answer changes nothing", async () => {
    const { pairings, ask, askId } = start();
    const { id, code } = pairings.create();
    const line = new AbortController();
    const waiting = ask({ code }, "Mine", line.signal);
    pairings.answer(askId(id), true);
    line.abort();
    expect(await waiting).toMatchObject({ name: "Mine" });
    expect(pairings.state(id)).toEqual({ status: "paired" });
  });

  test("a phone that hung up before it was heard is not asked about", async () => {
    const { pairings, ask } = start();
    const { id, code } = pairings.create();
    expect(await ask({ code }, "Gone", AbortSignal.abort())).toContain("no longer waiting");
    expect(pairings.state(id)).toEqual({ status: "open" });
  });
});
