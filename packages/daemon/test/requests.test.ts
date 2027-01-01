import { afterAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { CockpitError } from "../src/errors.ts";
import { Requests } from "../src/requests.ts";
import { Store } from "../src/store.ts";
import { quietLog, tempFolders } from "./helpers/samples.ts";

const folders = tempFolders();
afterAll(folders.clean);

function start() {
  const store = new Store({ path: join(folders.make(), "state.db"), log: quietLog().log });
  let count = 0;
  const work = async () => ({ count: ++count });
  return { store, requests: new Requests(store, () => 1), work, times: () => count };
}

describe("once", () => {
  test("a repeat gets the first result, also after a restart", async () => {
    const { store, requests, work, times } = start();
    const first = { known: true, value: { count: 1 } };
    expect(await requests.once("k", work)).toEqual(first);
    expect(await requests.once("k", work)).toEqual(first);
    expect(await new Requests(store).once("k", work)).toEqual(first);
    expect(times()).toBe(1);
    expect(await requests.once("other", work)).toEqual({ known: true, value: { count: 2 } });
  });

  test("a repeat during the work waits for the same result", async () => {
    const { requests, times, work } = start();
    const gate = Promise.withResolvers<void>();
    const slow = async () => {
      await gate.promise;
      return work();
    };
    const both = Promise.all([requests.once("k", slow), requests.once("k", slow)]);
    gate.resolve();
    const [first, second] = await both;
    expect(second).toEqual(first);
    expect(times()).toBe(1);
  });

  test("after a crash in the middle, nobody can tell", async () => {
    const { store, requests, work, times } = start();
    store.rememberRequest("k", 1);
    expect(await requests.once("k", work)).toEqual({ known: false });
    expect(times()).toBe(0);
  });

  test("a request that did nothing may be tried again", async () => {
    const { requests, work } = start();
    const refuse = () => Promise.reject(new CockpitError("conflict", "busy"));
    await expect(requests.once("k", refuse)).rejects.toThrow("busy");
    expect(await requests.once("k", work)).toEqual({ known: true, value: { count: 1 } });
  });

  test("an unclear failure is never tried again", async () => {
    const { requests, work, times } = start();
    const broken = () => Promise.reject(new Error("pipe"));
    await expect(requests.once("k", broken)).rejects.toThrow("pipe");
    expect(await requests.once("k", work)).toEqual({ known: false });
    expect(times()).toBe(0);
  });
});
