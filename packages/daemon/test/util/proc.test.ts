import { expect, test } from "bun:test";
import { findAgain, inspectProcess } from "../../src/util/proc.ts";

test("tells when a process started and what it runs", () => {
  const before = Date.now();
  const child = Bun.spawn(["sleep", "30"]);
  const info = inspectProcess(child.pid);
  expect(info).toMatchObject({ pid: child.pid, program: "sleep" });
  expect(Math.abs((info?.startedAt ?? 0) - before)).toBeLessThan(3_000);
  child.kill();
});

test("finds the same process again, but not a later one with its ID", () => {
  const self = inspectProcess(process.pid);
  if (!self) throw new Error("we are running");
  const { pid, startedAt } = self;
  expect(findAgain(self)).toEqual(self);
  expect(findAgain({ pid, startedAt: startedAt - 2_000 })).toEqual(self);
  expect(findAgain({ pid, startedAt: startedAt + 2_000 })).toEqual(self);
  expect(findAgain({ pid, startedAt: startedAt - 3_000 })).toBeNull();
  expect(findAgain({ pid, startedAt: startedAt + 3_000 })).toBeNull();
});

test("a process that ended is not found", async () => {
  const child = Bun.spawn(["true"]);
  await child.exited;
  expect(inspectProcess(child.pid)).toBeNull();
});
