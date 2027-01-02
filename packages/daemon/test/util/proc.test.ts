import { describe, expect, test } from "bun:test";
import { findAgain, inspectProcess, type PsResult } from "../../src/util/proc.ts";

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

describe("when ps and its output disagree", () => {
  const line = "S    Sat Jan  2 04:20:48 2027     /bin/sleep\n";
  const found = { pid: 7, startedAt: Date.UTC(2027, 0, 2, 4, 20, 48), program: "sleep" };
  /** Gives these results in turn, and counts how many were asked for. */
  const play = (...results: PsResult[]) => {
    let calls = 0;
    const ps = () => results[Math.min(calls++, results.length - 1)] ?? { exitCode: 1, text: "" };
    return { ps, calls: () => calls };
  };

  test("regression: output that got lost on a busy Mac doesn't mean the process is gone", () => {
    const lost = { exitCode: 0, text: "" };
    const { ps, calls } = play(lost, lost, { exitCode: 0, text: line });
    expect(inspectProcess(7, ps)).toEqual(found);
    expect(calls()).toBe(3);
  });

  test("it says so when the output stays lost", () => {
    const { ps, calls } = play({ exitCode: 0, text: "" });
    expect(() => inspectProcess(7, ps)).toThrow("Could not read what ps says about process 7");
    expect(calls()).toBe(5);
  });

  test("it asks once when the process is gone, or has only its exit code left", () => {
    for (const result of [
      { exitCode: 1, text: "" },
      { exitCode: 0, text: line.replace("S ", "Z ").replace("/bin/sleep", "<defunct>") },
    ]) {
      const { ps, calls } = play(result);
      expect(inspectProcess(7, ps)).toBeNull();
      expect(calls()).toBe(1);
    }
  });
});
