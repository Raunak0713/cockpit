import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import type { LogLevel } from "../../src/config.ts";
import { createLogger, RECENT_LIMIT } from "../../src/util/log.ts";

const TIME = Date.UTC(2027, 0, 1);
const TOKEN = ["d_AbCdEfGh12345678", "sEcReTsEcReT99"].join(".");

function setup(level?: LogLevel) {
  const lines: string[] = [];
  const log = createLogger({ level, now: () => TIME, write: (line) => void lines.push(line) });
  return { log, lines, entries: () => lines.map((line) => JSON.parse(line)) };
}

describe("logger", () => {
  test("writes one JSON object per line", () => {
    const { log, lines, entries } = setup();
    log.info("started", { port: 1, text: "a\nb" });
    log.warn("plain");
    expect(lines.every((line) => line.indexOf("\n") === line.length - 1)).toBe(true);
    expect(entries()).toEqual([
      {
        time: "2027-01-01T00:00:00.000Z",
        level: "info",
        message: "started",
        context: { port: 1, text: "a\nb" },
      },
      { time: "2027-01-01T00:00:00.000Z", level: "warn", message: "plain" },
    ]);
  });

  test("leaves out lines below its level", () => {
    const levels = (level?: LogLevel) => {
      const { log, entries } = setup(level);
      for (const each of ["debug", "info", "warn", "error"] as const) log[each]("x");
      return entries().map((e) => e.level);
    };
    expect(levels("debug")).toEqual(["debug", "info", "warn", "error"]);
    expect(levels()).toEqual(["info", "warn", "error"]);
    expect(levels("error")).toEqual(["error"]);
  });

  test("redacts the message and the context, in the lines and in memory", () => {
    const { log, lines } = setup();
    log.error(`bad ${TOKEN}`, { nested: { text: TOKEN }, password: "hunter2" });
    for (const text of [lines.join(""), JSON.stringify(log.recent())]) {
      expect(text).toContain("[REDACTED]");
      expect(text).not.toContain("sEcReT");
      expect(text).not.toContain("hunter2");
    }
  });

  test("shows what an error says, redacted", () => {
    const { log, entries } = setup();
    log.error("failed", { error: new TypeError(`no ${TOKEN}`) });
    expect(entries()[0].context.error).toEqual({
      name: "TypeError",
      message: "no d_AbCdEfGh12345678.[REDACTED]",
    });
  });

  test("a child adds its context, and the line's own context wins", () => {
    const { log, entries } = setup();
    const child = log.child({ session: "s1", step: 1 }).child({ agent: "pi" });
    child.info("x", { step: 2 });
    log.info("y");
    expect(entries()[0].context).toEqual({ session: "s1", agent: "pi", step: 2 });
    expect(entries()[1].context).toBeUndefined();
  });

  test("remembers the latest warnings and errors, even those below its level", () => {
    const { log } = setup("error");
    log.info("not kept");
    for (let i = 0; i <= RECENT_LIMIT; i++) log.child({}).warn(`w${i}`);
    log.error("last");
    const kept = log.recent().map((e) => e.message);
    expect(kept.length).toBe(RECENT_LIMIT);
    expect(kept[0]).toBe("w2");
    expect(kept.at(-1)).toBe("last");
    log.recent().pop();
    expect(log.recent().length).toBe(RECENT_LIMIT);
  });

  test("never throws on context that is not JSON", () => {
    const { log, entries } = setup();
    const loop: Record<string, unknown> = {};
    loop.self = loop;
    log.info("loop", loop);
    log.info("big", { n: 1n });
    expect(entries().map((e) => e.message)).toEqual(["loop", "big"]);
    expect(entries()[1].context).toEqual({ dropped: "the context could not be written as JSON" });
  });

  test("writes to stderr with the current time unless told otherwise", () => {
    const script = resolve(import.meta.dir, "../../src/util/log.ts");
    const code = `import { createLogger } from ${JSON.stringify(script)}; createLogger().info("hi")`;
    const before = Date.now();
    const run = Bun.spawnSync([process.execPath, "-e", code], { stderr: "pipe", stdout: "pipe" });
    expect(run.stdout.toString()).toBe("");
    const entry = JSON.parse(run.stderr.toString());
    expect(entry).toMatchObject({ level: "info", message: "hi" });
    expect(Date.parse(entry.time)).toBeGreaterThanOrEqual(before);
  });
});
