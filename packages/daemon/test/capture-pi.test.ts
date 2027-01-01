import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { capturePi, createLineSplitter, defaultCaptureCommands } from "../scripts/capture-pi.ts";

const FAKE_PI = resolve(import.meta.dir, "helpers", "fake-pi-capture.ts");

describe("capture-pi harness", () => {
  test("default capture plan is ordered and read-only", () => {
    const commands = defaultCaptureCommands();
    expect(commands.map((c) => c.type)).toEqual([
      "get_state",
      "get_available_models",
      "get_available_thinking_levels",
      "get_commands",
      "get_session_stats",
    ]);
    expect(commands.map((c) => c.id)).toEqual(["1", "2", "3", "4", "5"]);
  });

  test("line splitter splits on LF only, strips CR and keeps Unicode separators intact", () => {
    const splitter = createLineSplitter();
    expect(splitter.push('{"a":1}\r\n{"b":')).toEqual(['{"a":1}']);
    expect(splitter.push('2}\n{"c":"line\u2028sep\u2029still"}\n')).toEqual([
      '{"b":2}',
      '{"c":"line\u2028sep\u2029still"}',
    ]);
    expect(splitter.push("tail-no-newline")).toEqual([]);
    expect(splitter.flush()).toBe("tail-no-newline");
    expect(splitter.flush()).toBe("");
  });

  test("captures every stdout line verbatim and correlates responses by id", async () => {
    expect(existsSync(FAKE_PI)).toBe(true);
    const dir = mkdtempSync(join(tmpdir(), "cockpit-capture-"));
    try {
      const outFile = join(dir, "nested", "basic.jsonl");
      const result = await capturePi({ outFile, piBinary: FAKE_PI, timeoutMs: 4000 });
      expect(result.lines.length).toBeGreaterThanOrEqual(6);
      expect(result.lines[0]).toBe(JSON.stringify({ type: "agent_start" }));
      for (const id of ["1", "2", "3", "4", "5"]) {
        expect(result.responses[id]?.success).toBe(true);
      }
      expect(result.responses["1"]?.command).toBe("get_state");
      const onDisk = readFileSync(outFile, "utf8").trimEnd().split("\n");
      expect(onDisk).toEqual(result.lines);
      const parsed = onDisk.map((line) => JSON.parse(line));
      expect(parsed.filter((r) => r.type === "response").length).toBe(5);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("times out with a clear error and kills a hanging agent", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cockpit-capture-"));
    try {
      const outFile = join(dir, "hang.jsonl");
      let message = "";
      try {
        await capturePi({
          outFile,
          piBinary: FAKE_PI,
          timeoutMs: 250,
          env: { FAKE_PI_HANG: "1" },
        });
      } catch (err) {
        message = err instanceof Error ? err.message : String(err);
      }
      expect(message).toContain("timeout");
      expect(existsSync(outFile)).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
