import { expect, test } from "bun:test";
import { Fresh } from "../../src/util/fresh.ts";

function start() {
  const time = { now: 0 };
  const loads: Array<ReturnType<typeof Promise.withResolvers<string>>> = [];
  const load = () => {
    const next = Promise.withResolvers<string>();
    loads.push(next);
    return next.promise;
  };
  return { time, loads, fresh: new Fresh(load, 100, () => time.now) };
}

test("loads once for everyone who waits, and then keeps it", async () => {
  const { time, loads, fresh } = start();
  const both = Promise.all([fresh.get(), fresh.get()]);
  loads[0]?.resolve("a");
  expect(await both).toEqual(["a", "a"]);
  time.now = 100;
  expect(await fresh.get()).toBe("a");
  expect(loads).toHaveLength(1);
});

test("gives what is old at once, and loads the next one behind it", async () => {
  const { time, loads, fresh } = start();
  const first = fresh.get();
  loads[0]?.resolve("a");
  await first;
  time.now = 101;
  expect([await fresh.get(), await fresh.get()]).toEqual(["a", "a"]);
  expect(loads).toHaveLength(2);
  loads[1]?.resolve("b");
  await loads[1]?.promise;
  await Promise.resolve();
  expect(await fresh.get()).toBe("b");
});

test("a failure is told only if there is nothing else, and the next one tries again", async () => {
  const { time, loads, fresh } = start();
  const first = fresh.get();
  loads[0]?.reject(new Error("no"));
  await expect(first).rejects.toThrow("no");
  const second = fresh.get();
  loads[1]?.resolve("a");
  expect(await second).toBe("a");
  time.now = 101;
  await fresh.get();
  loads[2]?.reject(new Error("no"));
  await Bun.sleep(0);
  expect(await fresh.get()).toBe("a");
  expect(loads).toHaveLength(4);
});
