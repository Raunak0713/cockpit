import { describe, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { SCENARIOS } from "../scripts/pi-scenarios.ts";
import {
  cleanRecording,
  parseRecordArgs,
  privateWords,
  type RecordedLine,
  recordPi,
} from "../scripts/record-pi.ts";

const FAKE_PI = resolve(import.meta.dir, "helpers/fake-pi-record.ts");
const KEY = ["k9", "QwErTyUiOp"].join("-");
const fake = { model: "acme/small", piBinary: FAKE_PI, timeoutMs: 5_000 };
const scenario = (name: string) => {
  const found = SCENARIOS.find((s) => s.name === name);
  if (!found) throw new Error(`no scenario ${name}`);
  return found;
};
const leftovers = () => readdirSync(tmpdir()).filter((f) => f.startsWith("cockpit-record-"));

describe("recordPi", () => {
  test("there is one scenario for each recording in the plan", () => {
    expect(SCENARIOS.map((s) => s.name)).toEqual([
      "text",
      "thinking",
      "tools",
      "approve",
      "deny",
      "steer",
      "stop",
      "error",
      "compact",
      "entries",
    ]);
  });

  test("every scenario runs to its end", async () => {
    const all = await Promise.all(SCENARIOS.map((s) => recordPi({ ...fake, scenario: s })));
    for (const lines of all) expect(lines.at(-1)?.dir).toBe("out");
  }, 30_000);

  test("keeps both directions in order, with rising time offsets", async () => {
    const lines = await recordPi({ ...fake, scenario: scenario("approve") });
    expect(lines.map((l) => `${l.dir} ${l.msg.type}`)).toEqual([
      "in prompt",
      "out response",
      "out agent_start",
      "out message_update",
      "out extension_ui_request",
      "in extension_ui_response",
      "out answered",
      "out agent_settled",
    ]);
    expect(lines[6]?.msg.value).toBe('{"decision":"allow"}');
    const times = lines.map((l) => l.t);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  test("leaves your own pi setup out, and loads the gate only when asked", async () => {
    const args = async (name: string) =>
      JSON.stringify((await recordPi({ ...fake, scenario: scenario(name) }))[1]?.msg.data);
    const plain = await args("text");
    for (const flag of ["--no-extensions", "--no-skills", "--no-context-files", "--no-mcp"]) {
      expect(plain).toContain(flag);
    }
    expect(plain).not.toContain("cockpit-gate");
    expect(await args("approve")).toContain("cockpit-gate.ts");
  });

  test("removes the folder, key, provider and address, and deletes the folder", async () => {
    const before = leftovers().length;
    const env = { FAKE_API_KEY: KEY };
    const text = JSON.stringify(await recordPi({ ...fake, env, scenario: scenario("text") }));
    expect(text).toContain("cwd <TMP>/project key <TOKEN>");
    expect(text).toContain("https://provider.example/v1");
    for (const secret of [KEY, "corp.example", "acme", "cockpit-record-"]) {
      expect(text).not.toContain(secret);
    }
    expect(leftovers().length).toBeLessThanOrEqual(before);
  });

  test("says why when pi exits early or stops answering", async () => {
    const run = (FAKE_PI_MODE: string, timeoutMs: number) =>
      recordPi({ ...fake, timeoutMs, env: { FAKE_PI_MODE }, scenario: scenario("text") });
    await expect(run("crash", 5_000)).rejects.toThrow("pi exited with code 3: no such model");
    await expect(run("silent", 200)).rejects.toThrow(
      "gave up waiting for the response to get_state",
    );
  });
});

describe("cleanRecording", () => {
  const clean = (msg: Record<string, unknown>, extra: string[] = []) => {
    const words = privateWords({
      root: "/tmp/r1",
      model: "acme/small",
      env: { MY_API_KEY: KEY, EMPTY_TOKEN: "", EDITOR: "editor-name" },
      user: "zelda42",
      host: "zeldas-mac",
      extra,
    });
    const line: RecordedLine = { t: 1, dir: "out", msg };
    return cleanRecording([line], words)[0]?.msg;
  };

  test("replaces private words anywhere, whatever the case", () => {
    expect(clean({ a: [`${KEY} Zelda42 ZELDAS-MAC /tmp/r1/x`], provider: "Acme" })).toEqual({
      a: ["<TOKEN> <USER> <HOST> <TMP>/x"],
      provider: "example-provider",
    });
    expect(clean({ a: "Acme Corp said editor-name" }, ["Acme Corp"])).toEqual({
      a: "<PRIVATE> said editor-name",
    });
  });

  test("hides a provider's host outside its address too", () => {
    expect(
      clean({ baseUrl: "https://llm.corp.example/v1", error: "llm.corp.example said no" }),
    ).toEqual({ baseUrl: "https://provider.example/v1", error: "provider.example said no" });
    expect(clean({ baseUrl: "not a url" })).toEqual({ baseUrl: "not a url" });
  });

  test("keeps only the harmless parts of the system prompt", () => {
    const sections = { preamble: "Hi.", cwd: "/tmp/r1", skills: "mine", rules: ["mine"] };
    expect(clean({ sections, skills: "a word" })).toEqual({
      sections: { preamble: "Hi.", cwd: "<TMP>", skills: "<REMOVED>", rules: "<REMOVED>" },
      skills: "a word",
    });
  });

  test("leaves everything else alone", () => {
    const msg = { n: 1, ok: true, none: null, list: [1, "two"], text: "plain $& text" };
    expect(clean(msg)).toEqual(msg);
  });

  test("ignores words too short to replace safely", () => {
    const words = privateWords({ root: "/tmp/r1", model: "ab/c", env: { KEY: "x" }, user: "al" });
    expect(words.map(([text]) => text)).not.toContain("al");
    expect(words.map(([text]) => text)).not.toContain("ab");
    expect(words.map(([text]) => text)).not.toContain("x");
  });
});

describe("parseRecordArgs", () => {
  test("reads the options and has safe defaults", () => {
    expect(parseRecordArgs(["--model", "a/b"])).toEqual({
      model: "a/b",
      out: ".gate/pi-recordings",
      only: [],
      pi: "pi",
    });
    const all = ["--model", "a/b", "--only", "text,stop", "--out", "o", "--pi", "p"];
    expect(parseRecordArgs(all)).toEqual({
      model: "a/b",
      out: "o",
      only: ["text", "stop"],
      pi: "p",
    });
  });

  test("refuses what it does not understand", () => {
    expect(() => parseRecordArgs([])).toThrow("--model");
    expect(() => parseRecordArgs(["--model", "nope"])).toThrow("--model");
    expect(() => parseRecordArgs(["--model"])).toThrow("needs a value");
    expect(() => parseRecordArgs(["--model", "a/b", "--x", "y"])).toThrow("--x");
    expect(() => parseRecordArgs(["--model", "a/b", "--only", "nope"])).toThrow("nope");
  });

  test("the command writes one file per recording", () => {
    const out = mkdtempSync(join(tmpdir(), "cockpit-recordings-"));
    try {
      const script = resolve(import.meta.dir, "../scripts/record-pi.ts");
      const args = ["--model", "acme/small", "--only", "text", "--out", out, "--pi", FAKE_PI];
      const run = Bun.spawnSync(["bun", "run", script, ...args]);
      expect(run.exitCode).toBe(0);
      expect(readdirSync(out)).toEqual(["text.jsonl"]);
      const lines = readFileSync(join(out, "text.jsonl"), "utf8").trimEnd().split("\n");
      expect(JSON.parse(lines[0] ?? "")).toMatchObject({ dir: "in", msg: { type: "get_state" } });
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });
});
