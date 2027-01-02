import { afterAll, describe, expect, test } from "bun:test";
import { realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { type ProcessExit, type ProcessOptions, startProcess } from "../src/process.ts";
import { createLogger } from "../src/util/log.ts";

const CHILD = resolve(import.meta.dir, "helpers/child.ts");
const pids: number[] = [];

function start(mode: string, options: Partial<ProcessOptions> = {}) {
  const records: unknown[] = [];
  const exits: ProcessExit[] = [];
  const lines: string[] = [];
  let onReady: () => void;
  const ready = new Promise<void>((done) => {
    onReady = done;
  });
  const child = startProcess({
    name: "child",
    command: [process.execPath, "run", CHILD, mode, "a b", "$HOME;ls"],
    cwd: tmpdir(),
    env: { GIVEN: "yes" },
    log: createLogger({ write: (line) => void lines.push(line) }),
    onRecord: (record) => {
      records.push(record);
      onReady();
    },
    onExit: (exit) => void exits.push(exit),
    closeMs: 3_000,
    termMs: 2_000,
    ...options,
  });
  pids.push(child.pid);
  const messages = () => lines.map((line) => JSON.parse(line).message as string);
  return { child, records, exits, lines, messages, ready };
}

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

describe("startProcess", () => {
  afterAll(() => {
    expect(pids.filter(isRunning)).toEqual([]);
  });

  test("passes arguments and the chosen environment as they are", async () => {
    const { child, records, ready } = start("echo");
    await ready;
    await child.close();
    expect(records[0]).toEqual({
      env: "yes",
      cwd: realpathSync(tmpdir()),
      args: ["a b", "$HOME;ls"],
    });
  });

  test("sends and receives records in order, then exits cleanly when closed", async () => {
    const { child, records, exits, messages } = start("echo");
    await Promise.all([1, 2, 3].map((n) => child.write({ n })));
    const exit = await child.close();
    expect(records.slice(1)).toEqual([
      { echo: { n: 1 } },
      { echo: { n: 2 } },
      { echo: { n: 3 } },
      { bye: true },
    ]);
    expect(exit).toEqual({ code: 0, signal: null });
    expect(exits).toEqual([exit]);
    expect(messages()).toEqual([]);
  });

  test("a large write waits for a slow reader and arrives whole", async () => {
    const { child, records } = start("slow");
    const size = 2_000_000;
    await child.write({ big: "x".repeat(size) });
    await child.write({ n: 1 });
    await child.close();
    expect(records.slice(1)).toEqual([{ echo: size }, { echo: { n: 1 } }, { bye: true }]);
  });

  test("keeps every record of a flood, and exits once after the last one", async () => {
    let atExit = 0;
    const seen: unknown[] = [];
    const { child, exits } = start("flood", {
      onRecord: (record) => void seen.push(record),
      onExit: () => {
        atExit = seen.length;
      },
    });
    await child.exited;
    expect(atExit).toBe(20_000);
    expect(seen.at(-1)).toEqual({ i: 19_999 });
    expect(exits).toEqual([]);
  });

  test("reports a crash once, with its last words in the log", async () => {
    const { child, exits, lines } = start("crash");
    expect(await child.exited).toEqual({ code: 7, signal: null });
    await child.close();
    expect(exits).toEqual([{ code: 7, signal: null }]);
    const texts = lines.map((line) => JSON.parse(line).context);
    expect(texts).toEqual([
      { process: "child", text: "first problem" },
      { process: "child", text: "last words" },
    ]);
  });

  test("skips broken lines and a half line at the end, without logging their text", async () => {
    const { child, records, lines, messages } = start("half");
    await child.exited;
    expect(records).toEqual([{ whole: 1 }]);
    expect(messages()).toEqual(Array(2).fill("skipped a bad line from the agent"));
    expect(lines.join("")).not.toContain("half");
  });

  test("counts the broken lines that come in a row, however they arrive", async () => {
    const counts: number[] = [];
    const { child } = start("garbled", { onBadLines: (inARow) => void counts.push(inARow) });
    await child.exited;
    expect(counts).toEqual([1, 2, 1, 1, 2, 3]);
  });

  test("sends SIGTERM when closing the input is not enough", async () => {
    const { child, ready, messages } = start("deaf", { closeMs: 50 });
    await ready;
    expect(await child.close()).toEqual({ code: null, signal: "SIGTERM" });
    expect(messages().length).toBe(1);
  });

  test("sends SIGKILL when SIGTERM is ignored, and only closes once", async () => {
    const { child, ready, exits, records } = start("stubborn", { closeMs: 50, termMs: 300 });
    await ready;
    const both = await Promise.all([child.close(), child.close()]);
    expect(both[0]).toEqual({ code: null, signal: "SIGKILL" });
    expect(both[1]).toBe(both[0]);
    expect(exits.length).toBe(1);
    expect(records).toContainEqual({ ignored: "SIGTERM" });
  });

  test("a write fails once the child is closing or gone, and one that was waiting does not hang", async () => {
    const { child, ready } = start("deaf", { closeMs: 50 });
    await ready;
    const waiting = child.write({ big: "x".repeat(2_000_000) });
    const closed = child.close();
    await expect(child.write({ n: 1 })).rejects.toThrow("child is not running");
    await Promise.allSettled([waiting]);
    expect((await closed).signal).toBe("SIGTERM");
    const crashed = start("crash").child;
    await crashed.exited;
    await expect(crashed.write({ n: 1 })).rejects.toThrow("child is not running");
  });

  test("a failing handler is logged and does not stop the rest", async () => {
    let calls = 0;
    const { child, messages } = start("flood", {
      onRecord: () => {
        calls++;
        if (calls === 1) throw new Error("oops");
      },
      onExit: () => {
        throw new Error("oops");
      },
    });
    await child.exited;
    expect(calls).toBe(20_000);
    expect(messages()).toEqual(["failed to handle a record", "failed to handle the exit"]);
  });

  test("still reports the exit when a grandchild keeps the output open", async () => {
    const { child, exits, messages } = start("orphan");
    await child.exited;
    expect(exits).toEqual([{ code: 0, signal: null }]);
    expect(messages()).toEqual(["output stayed open after exit"]);
  });

  test("throws at once when the program does not exist", () => {
    expect(() => start("echo", { command: ["cockpit-no-such-program"] })).toThrow();
  });
});
