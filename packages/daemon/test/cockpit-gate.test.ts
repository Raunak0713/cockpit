import { describe, expect, test } from "bun:test";
import cockpitGate, { APPROVAL_TITLE, STATUS_KEY } from "../extensions/cockpit-gate.ts";

type Gate = Parameters<typeof cockpitGate>[0];
type Context = Parameters<Parameters<Gate["on"]>[1]>[1];

function load(answer: string | undefined, { hasUI = true, waits = false } = {}) {
  const stop = new AbortController();
  const handlers = new Map<string, (event: never, ctx: Context) => Promise<unknown>>();
  const asked: Array<{ title: string; details: unknown }> = [];
  const statuses: string[] = [];
  cockpitGate({ on: (name: string, handler: never) => void handlers.set(name, handler) });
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
});
