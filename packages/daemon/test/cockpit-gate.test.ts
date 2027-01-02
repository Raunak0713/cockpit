import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import cockpitGate, { APPROVAL_TITLE, STATUS_KEY, whyPrivate } from "../extensions/cockpit-gate.ts";
import { tempFolders } from "./helpers/samples.ts";

// Fails the type check if pi changes what the gate relies on.
cockpitGate satisfies (pi: ExtensionAPI) => void;

type Gate = Parameters<typeof cockpitGate>[0];
type Context = Parameters<Parameters<Gate["on"]>[1]>[1];

function load(
  answer: string | undefined,
  { hasUI = true, waits = false, toolPath = "builtin:" } = {},
) {
  const stop = new AbortController();
  const handlers = new Map<string, (event: never, ctx: Context) => Promise<unknown>>();
  const asked: Array<{ title: string; details: unknown }> = [];
  const statuses: string[] = [];
  const names = ["read", "grep", "find", "ls", "bash", "edit", "write"];
  cockpitGate({
    on: (name: string, handler: never) => void handlers.set(name, handler),
    getAllTools: () => names.map((name) => ({ name, sourceInfo: { path: `${toolPath}${name}` } })),
  });
  const ctx: Context = {
    hasUI,
    cwd: "/work/demo",
    signal: stop.signal,
    ui: {
      input: async (title, details, { signal }) => {
        asked.push({ title, details: JSON.parse(details) });
        if (!waits) return answer;
        // Like pi, which closes the dialog when the signal fires, and otherwise keeps waiting.
        return new Promise((done) => signal?.addEventListener("abort", () => done(undefined)));
      },
      setStatus: (key, text) => void statuses.push(`${key}=${text}`),
    },
  };
  const fire = (name: string, event: unknown) => handlers.get(name)?.(event as never, ctx);
  const call = (toolName: string, input: unknown = {}) =>
    fire("tool_call", { toolCallId: "c1", toolName, input });
  return { asked, statuses, fire, call, stop };
}

describe("cockpit gate", () => {
  test("reading and searching never ask", async () => {
    const gate = load(undefined);
    for (const tool of ["read", "grep", "find", "ls"]) {
      expect(await gate.call(tool)).toBeUndefined();
    }
    expect(gate.asked).toEqual([]);
  });

  test("everything else asks with the full details, and runs after a yes", async () => {
    const gate = load('{"decision":"allow"}');
    expect(await gate.call("bash", { command: "ls" })).toBeUndefined();
    expect(gate.asked).toEqual([
      {
        title: APPROVAL_TITLE,
        details: {
          toolCallId: "c1",
          toolName: "bash",
          input: { command: "ls" },
          cwd: "/work/demo",
        },
      },
    ]);
  });

  test("a no carries the message back to the agent", async () => {
    expect(await load('{"decision":"deny","message":"Use a branch."}').call("write")).toEqual({
      block: true,
      reason: "Use a branch.",
    });
  });

  test("anything that is not a clear yes blocks the call", async () => {
    const unclear = [undefined, "", "allow", "null", "{}", "[]", '{"decision":"ALLOW"}', "{oops"];
    for (const answer of unclear) {
      expect(await load(answer).call("edit")).toEqual({
        block: true,
        reason: "Denied from Cockpit.",
      });
    }
  });

  test("blocks without asking when nothing is connected", async () => {
    const gate = load('{"decision":"allow"}', { hasUI: false });
    expect(await gate.call("bash")).toEqual({
      block: true,
      reason: "Cockpit is not connected, so this was blocked.",
    });
    expect(gate.asked).toEqual([]);
  });

  test("an approved call can no longer be changed", async () => {
    const event = { toolCallId: "c1", toolName: "bash", input: { command: "ls", env: { A: "1" } } };
    await load('{"decision":"allow"}').fire("tool_call", event);
    expect(() => {
      event.input.command = "rm -rf ~";
    }).toThrow();
    expect(() => {
      event.input.env.A = "2";
    }).toThrow();
  });

  test("regression: stopping the run while it asks blocks the call and does not hang", async () => {
    const gate = load(undefined, { waits: true });
    const call = gate.call("bash", { command: "ls" });
    gate.stop.abort();
    expect(await call).toEqual({ block: true, reason: "Denied from Cockpit." });
  });

  test("announces itself when a client is connected", async () => {
    const gate = load(undefined);
    await gate.fire("session_start", {});
    expect(gate.statuses).toEqual([`${STATUS_KEY}=ready`]);
    const alone = load(undefined, { hasUI: false });
    await alone.fire("session_start", {});
    expect(alone.statuses).toEqual([]);
  });

  test("a tool that only has a familiar name asks, and says why", async () => {
    const gate = load(undefined, { toolPath: "/extensions/" });
    expect(await gate.call("read", { path: "a.txt" })).toMatchObject({ block: true });
    expect(gate.asked[0]?.details).toMatchObject({
      reason: 'Another pi extension replaced "read".',
    });
    await gate.call("bash", { command: "ls" });
    expect(gate.asked[1]?.details).toMatchObject({
      reason: 'Another pi extension replaced "bash".',
    });
  });

  test("a private file asks, and is blocked when nothing is connected", async () => {
    const gate = load(undefined);
    expect(await gate.call("read", { path: ".env" })).toMatchObject({ block: true });
    expect(gate.asked).toHaveLength(1);
    const alone = load(undefined, { hasUI: false });
    expect(await alone.call("read", { path: "../other/a.txt" })).toMatchObject({ block: true });
  });

  test("a read that needed no question can't be changed afterwards", async () => {
    const event = { toolCallId: "c1", toolName: "read", input: { path: "a.txt" } };
    expect(await load(undefined).fire("tool_call", event)).toBeUndefined();
    expect(() => {
      event.input.path = "/etc/passwd";
    }).toThrow();
  });
});

describe("what may be read without asking", () => {
  const folders = tempFolders();
  const root = realpathSync(folders.make());
  const cwd = join(root, "shop");
  mkdirSync(join(cwd, "src"), { recursive: true });
  writeFileSync(join(cwd, "src/a.txt"), "a");
  writeFileSync(join(root, "secret.txt"), "s");
  symlinkSync(join(root, "secret.txt"), join(cwd, "innocent.txt"));
  symlinkSync(root, join(cwd, "up"));
  symlinkSync(join(root, "secret.txt"), join(cwd, "it\u2019s.txt"));
  afterAll(folders.clean);

  test.each([
    [{}],
    [{ path: "." }],
    [{ path: "src/a.txt" }],
    [{ path: "@src/a.txt" }],
    [{ path: join(cwd, "src") }],
    [{ path: "src/not-there.txt" }],
    [{ path: "..config/a" }],
    [{ path: ".env.example" }],
    [{ path: "src/keyboard.ts" }],
    [{ path: "src", glob: "*.ts" }],
    [{ path: "src", pattern: "API_KEY in .env" }],
  ])("%j is fine", (input) => {
    expect(whyPrivate(input, cwd)).toBeNull();
  });

  test("a project behind a link is still the project", () => {
    expect(whyPrivate({ path: "src/a.txt" }, join(cwd, "up/shop"))).toBeNull();
  });

  test.each([
    [{ path: ".." }, "outside"],
    [{ path: "../secret.txt" }, "outside"],
    [{ path: "@../secret.txt" }, "outside"],
    [{ path: "/etc/passwd" }, "outside"],
    [{ path: `${cwd}-other/a` }, "outside"],
    [{ path: "innocent.txt" }, "outside"],
    [{ path: "up/new/file.txt" }, "outside"],
    [{ path: "~/notes.txt" }, "outside"],
    [{ path: "file:///etc/passwd" }, "outside"],
    [{ path: "it's.txt" }, "outside"],
    [{ path: ".env" }, "passwords"],
    [{ path: "src/.ENV.local" }, "passwords"],
    [{ path: ".ssh/config" }, "passwords"],
    [{ path: "certs/server.pem" }, "passwords"],
    [{ path: "id_ed25519" }, "passwords"],
    [{ path: "src", glob: "**/.env" }, "passwords"],
    [{ path: 7 }, "can't tell"],
  ])("%j asks", (input, why) => {
    expect(whyPrivate(input, cwd)).toContain(why);
  });
});
