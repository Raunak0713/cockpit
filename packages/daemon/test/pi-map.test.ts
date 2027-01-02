import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { TimelineItem } from "@cockpit/protocol";
import * as fc from "fast-check";
import type { RecordedLine } from "../scripts/record-pi.ts";
import {
  describeTool,
  PiMapper,
  PREVIEW_CHARS,
  showPath,
  statePatch,
  usagePatch,
} from "../src/adapters/pi-map.ts";
import type { AgentEvent } from "../src/adapters/types.ts";
import { readPatch } from "../src/util/diff.ts";

const CWD = "/recorded/project";

/** Applies the events as the daemon does, and keeps them. */
function start(options: { maxOutput?: number } = {}) {
  const mapper = new PiMapper({ sessionId: "s_1", cwd: "/work", now: () => 5, ...options });
  const events: AgentEvent[] = [];
  const items = new Map<string, Omit<TimelineItem, "seq">>();
  const keep = (more: AgentEvent[]) => {
    for (const event of more) {
      events.push(event);
      if (event.type === "item_start" || event.type === "item_end") {
        items.set(event.item.id, event.item);
      } else if (event.type === "item_update") {
        const item = items.get(event.itemId);
        if (item) items.set(event.itemId, { ...item, ...event.patch });
      } else if (event.type === "item_delta") {
        const item = items.get(event.itemId);
        if (item) items.set(event.itemId, { ...item, text: `${item.text}${event.delta}` });
      }
    }
  };
  return {
    ...{ mapper, events, keep },
    say: (...records: object[]) => {
      for (const record of records) keep(mapper.read(record));
    },
    items: () => [...items.values()],
    statuses: () => events.flatMap((e) => (e.type === "session_status" ? [e.status] : [])),
    patches: () => events.flatMap((e) => (e.type === "session_patch" ? [e.patch] : [])),
  };
}

/** One short line for each item: what a person would see. */
function outline(items: Array<Omit<TimelineItem, "seq">>): string[] {
  return items.map(({ kind, status, text, tool, diff, notice }) => {
    if (tool) {
      const end = tool.outcome ?? (tool.isError ? "failed" : status);
      return `${tool.name}: ${tool.title} [${end}] ${tool.resultPreview?.trim() ?? ""}`.trim();
    }
    if (diff) return `diff: ${diff.files[0]?.path} +${diff.additions} -${diff.deletions}`;
    const said = (notice?.text ?? text ?? "").split("\n")[0]?.slice(0, 60);
    return `${kind}: ${said}${status === "done" || kind === "error" ? "" : ` [${status}]`}`;
  });
}

/** Plays a recording, with the answers that were given in it. */
function replay(name: string) {
  const file = resolve(import.meta.dir, `fixtures/pi/${name}.jsonl`);
  const lines = readFileSync(file, "utf8").replaceAll("<TMP>", "/recorded").trimEnd().split("\n");
  const run = start();
  const mapper = new PiMapper({ sessionId: "s_1", cwd: CWD, now: () => 5 });
  const questions = new Map<unknown, string>();
  let count = 0;
  for (const line of lines) {
    const { dir, msg } = JSON.parse(line) as RecordedLine;
    if (dir === "out") {
      run.keep(mapper.read(msg));
      if (msg.method !== "input") continue;
      const callId = JSON.parse(String(msg.placeholder)).toolCallId;
      questions.set(msg.id, callId);
      const files = readPatch("--- x\n+++ plum.txt\n@@ -0,0 +1 @@\n+plum\n");
      run.keep(mapper.asked(callId, "a_1", files));
    } else if (msg.type === "extension_ui_response") {
      const isAllowed = String(msg.value).includes('"allow"');
      mapper.answered(questions.get(msg.id) ?? "", isAllowed);
    } else if (typeof msg.message === "string") {
      mapper.sending({ text: msg.message, clientMsgId: `cm_${++count}` });
    }
  }
  return run;
}

describe("recordings", () => {
  test("text", () => {
    const { items, events, statuses } = replay("text");
    expect(outline(items())).toEqual([
      "user_message: Without using tools, name three fruits in one short sentence",
      "assistant_text: Apples, bananas, and oranges.",
      "turn_summary: Done",
    ]);
    const streamed = events.map((e) => (e.type === "item_delta" ? e.delta : "")).join("");
    expect(streamed).toBe("Apples, bananas, and oranges.");
    expect(statuses()).toEqual(["running", "idle"]);
    expect(items()[0]?.clientMsgId).toBe("cm_1");
  });

  test("thinking", () => {
    const kinds = replay("thinking")
      .items()
      .map(({ kind }) => kind);
    expect(kinds).toEqual(["user_message", "thinking", "assistant_text", "turn_summary"]);
  });

  test("tools", () => {
    const { items } = replay("tools");
    const shown = outline(items()).filter((line) => !/^(thinking|user_message)/.test(line));
    expect(shown).toEqual([
      "read: Read fruit.txt [done] mango\npear",
      "edit: Edit fruit.txt [done] Successfully replaced 1 block(s) in fruit.txt.",
      "diff: fruit.txt +1 -1",
      "edit: Write new.txt [done] Successfully wrote to new.txt",
      "bash: cat fruit.txt new.txt [done] mango\nplum\nkiwi",
      expect.stringMatching(/^bash: cat missing\.txt \[failed\] .*No such file/s),
      expect.stringMatching(/^assistant_text: /),
      "turn_summary: Done",
    ]);
    const tools = items().filter(({ kind }) => kind === "tool_call");
    expect(tools.map(({ status }) => status)).toEqual(["done", "done", "done", "done", "error"]);
    expect(tools[0]?.durationMs).toBe(3);
  });

  test("approve", () => {
    const { items } = replay("approve");
    expect(outline(items()).slice(1)).toEqual([
      "edit: Write plum.txt [done] Successfully wrote to plum.txt",
      "diff: plum.txt +1 -0",
      "assistant_text: Done.",
      "turn_summary: Done",
    ]);
    expect(items()[1]?.approvalId).toBe("a_1");
  });

  test("deny", () => {
    const { items } = replay("deny");
    expect(outline(items()).slice(1, 2)).toEqual([
      "edit: Write plum.txt [denied] Not now. Leave the folder as it is and stop.",
    ]);
    expect(items()[1]).toMatchObject({ status: "done" });
    expect(items().some(({ kind }) => kind === "diff")).toBe(false);
  });

  test("steer", () => {
    const { items, patches } = replay("steer");
    const mine = items().filter(({ kind }) => kind === "user_message");
    expect(mine.map(({ clientMsgId }) => clientMsgId)).toEqual(["cm_1", "cm_2", "cm_3"]);
    expect(patches()).toContainEqual({
      queue: {
        steering: ["Also say the word mango in your answer."],
        followUp: ["Now say only the word pear."],
      },
    });
    expect(patches().at(-1)).toEqual({ queue: null });
  });

  test("stop", () => {
    const { items, statuses } = replay("stop");
    const ends = outline(items()).filter((line) => /^(edit|turn_summary|error)/.test(line));
    expect(ends).toEqual([
      "edit: Write plum.txt [failed] Operation aborted",
      "turn_summary: Stopped",
      "turn_summary: Stopped",
    ]);
    expect(statuses()).toEqual(["running", "idle", "running", "idle"]);
  });

  test("error", () => {
    const { items, events } = replay("error");
    expect(outline(items())).toEqual([
      "user_message: Say hello.",
      expect.stringMatching(/^error: 401/),
    ]);
    expect(events.at(-1)).toMatchObject({ status: "error", error: items()[1]?.text });
  });

  test("compact", () => {
    const { items } = replay("compact");
    expect(outline(items())).toContain("notice: pi shortened its memory of this conversation.");
  });

  test.each(["entries", "compact", "stop", "tools"])("%s leaves nothing open", (name) => {
    const { items } = replay(name);
    expect(items().filter(({ status }) => status === "streaming")).toEqual([]);
  });

  test.each(["text", "tools", "deny"])("%s never shows the system prompt", (name) => {
    expect(JSON.stringify(replay(name).events)).not.toContain("You are a coding assistant");
  });
});

const call = (id: string, name = "bash", args: object = { command: "ls" }) => ({
  ...{ type: "tool_execution_start", toolCallId: id, toolName: name, args },
});
const ended = (id: string, said: string, extra: object = {}) => ({
  ...{ type: "tool_execution_end", toolCallId: id, isError: false },
  result: { content: [{ type: "text", text: said }] },
  ...extra,
});
const user = (text: string) => ({
  type: "message_start",
  message: { role: "user", content: text },
});
const part = (type: string, contentIndex: number, extra: object) => ({
  ...{ type: "message_update", assistantMessageEvent: { type, contentIndex, ...extra } },
});
const assistant = (extra: object) => ({
  ...{ type: "message_end", message: { role: "assistant", content: [], ...extra } },
});
const SETTLED = { type: "agent_settled", aborted: false };

describe("sent messages", () => {
  test("the same text twice gets each id once, in order", () => {
    const { mapper, say, items } = start();
    mapper.sending({ text: "go", clientMsgId: "cm_1" });
    mapper.sending({ text: "go", clientMsgId: "cm_2" });
    say(user("go"), user("go"), user("go"));
    expect(items().map(({ clientMsgId }) => clientMsgId)).toEqual(["cm_1", "cm_2", undefined]);
  });

  test("a template shows as what was typed", () => {
    const { mapper, say, items } = start();
    mapper.sending({ text: "/review", clientMsgId: "cm_1" });
    say(user("Review all of the changes"));
    expect(items()).toMatchObject([{ text: "/review", clientMsgId: "cm_1" }]);
  });

  test("refused and dropped ones are forgotten", () => {
    const { mapper, say, items } = start();
    mapper.sending({ text: "a", clientMsgId: "cm_1" });
    mapper.sending({ text: "b", clientMsgId: "cm_2" });
    mapper.forget("cm_1");
    mapper.forgetQueued(["b"]);
    say(user("a"), user("b"));
    expect(items().every(({ clientMsgId }) => clientMsgId === undefined)).toBe(true);
  });

  test("one that pi dealt with itself is shown, and starts no run", () => {
    const { mapper, keep, items, statuses } = start();
    mapper.sending({ text: "/stats", clientMsgId: "cm_1" });
    keep(mapper.handled("cm_1"));
    keep(mapper.handled("cm_9"));
    expect(items()).toMatchObject([{ kind: "user_message", clientMsgId: "cm_1" }]);
    expect(statuses()).toEqual([]);
  });
});

describe("runs", () => {
  test("a run starts once, however pi says so, and only a started prompt starts one", () => {
    const { say, statuses } = start();
    const reply = (disposition: string) => ({
      ...{ type: "response", command: "prompt", success: true, data: { disposition } },
    });
    say(reply("queued"), reply("handled"), SETTLED);
    expect(statuses()).toEqual([]);
    say(reply("started"), { type: "agent_start" }, { type: "agent_end" }, { type: "agent_start" });
    expect(statuses()).toEqual(["running"]);
    say(SETTLED);
    expect(statuses()).toEqual(["running", "idle"]);
  });

  test("an error that a retry got over is not the end of the run", () => {
    const { say, statuses, items } = start();
    say({ type: "agent_start" }, assistant({ stopReason: "error", errorMessage: "529" }));
    say({ type: "auto_retry_start", errorMessage: "529" }, assistant({ stopReason: "stop" }));
    say(SETTLED);
    expect(statuses()).toEqual(["running", "idle"]);
    expect(outline(items())).toEqual([
      "notice: The model did not answer, so pi tries again. 529",
      "turn_summary: Done",
    ]);
  });

  test("a failure without a reason still says something, and the next run starts clean", () => {
    const { say, events, statuses } = start();
    say({ type: "agent_start" }, assistant({ stopReason: "error" }), SETTLED);
    expect(events.at(-1)).toMatchObject({ error: "The model failed." });
    say({ type: "agent_start" }, SETTLED);
    expect(statuses()).toEqual(["running", "error", "running", "idle"]);
  });
});

describe("messages", () => {
  test("empty parts make no items", () => {
    const { say, items } = start();
    say(part("text_start", 0, {}), part("text_end", 0, { content: "\n" }));
    say(part("thinking_delta", 1, { delta: "" }), part("thinking_end", 1, { content: "" }));
    expect(items()).toEqual([]);
  });

  test("the final text wins, and comes once", () => {
    const { say, items } = start();
    say(part("text_delta", 0, { delta: "helo" }), part("text_end", 0, { content: "hello" }));
    say(assistant({ content: [{ type: "text", text: "hello" }], stopReason: "stop" }));
    expect(outline(items())).toEqual(["assistant_text: hello"]);
  });

  test("a model that doesn't stream is shown from its final message", () => {
    const { say, items } = start();
    const content = [
      { type: "thinking", thinking: "hm" },
      { type: "text", text: "hello" },
    ];
    say(assistant({ content }));
    say(assistant({ content }));
    expect(outline(items())).toEqual([
      ...["thinking: hm", "assistant_text: hello", "thinking: hm", "assistant_text: hello"],
    ]);
  });

  test("text that was cut off is kept", () => {
    const { say, items } = start();
    say(part("text_delta", 0, { delta: "half" }), assistant({ stopReason: "aborted" }));
    expect(outline(items())).toEqual(["assistant_text: half"]);
  });
});

describe("tools", () => {
  test("a call is one card, from the message to the end", () => {
    const { say, items } = start();
    const toolCall = { id: "c1", name: "bash", arguments: { command: "ls" } };
    say(part("toolcall_end", 0, { toolCall }), call("c1"));
    expect(items()).toMatchObject([{ status: "streaming", tool: { title: "ls", callId: "c1" } }]);
    say(ended("c1", "a.txt", { durationMs: 12 }), ended("c1", "again"));
    expect(items()).toMatchObject([
      { status: "done", durationMs: 12, tool: { resultPreview: "a.txt" } },
    ]);
  });

  test("progress replaces the preview, and repeats nothing", () => {
    const { say, items, events } = start();
    const update = (text: string) => ({
      ...{ type: "tool_execution_update", toolCallId: "c1" },
      partialResult: { content: [{ type: "text", text }] },
    });
    say(call("c1"), update(""), update("one"), update("one"), update("one two"));
    expect(items()[0]?.tool?.resultPreview).toBe("one two");
    expect(events.filter(({ type }) => type === "item_update")).toHaveLength(2);
  });

  test("long output is cut, and the end of it is kept", () => {
    const { say, items } = start({ maxOutput: PREVIEW_CHARS * 2 });
    const long = `${"x".repeat(PREVIEW_CHARS * 3)}END`;
    say(call("c1"), ended("c1", long), call("c2"), ended("c2", long.slice(-PREVIEW_CHARS - 1)));
    const [first, second] = items().map(({ tool }) => tool);
    expect(first?.resultPreview).toHaveLength(PREVIEW_CHARS);
    expect(first?.output).toHaveLength(PREVIEW_CHARS * 2);
    expect(first?.output?.endsWith("END")).toBe(true);
    expect(first?.truncated).toBe(true);
    expect(second?.output).toHaveLength(PREVIEW_CHARS + 1);
    expect(second?.truncated).toBeUndefined();
  });

  test("a call that the person stopped is stopped, and not failed", () => {
    const { mapper, say, items } = start();
    say({ type: "agent_start" }, call("c1"), call("c2"), call("c3"));
    say(ended("c1", "fine"));
    mapper.isStopping = true;
    say(ended("c2", "Operation aborted", { isError: true }), { ...SETTLED, aborted: true });
    const tools = items().filter(({ kind }) => kind === "tool_call");
    expect(tools.map(({ tool, status }) => [tool?.outcome, status, tool?.isError])).toEqual([
      [undefined, "done", undefined],
      ["stopped", "error", undefined],
      ["stopped", "error", undefined],
    ]);
  });

  test("an allowed call that fails is a failure, also after an earlier no", () => {
    const { mapper, say, items } = start();
    say(call("c1"));
    mapper.answered("c1", false);
    mapper.answered("c1", true);
    mapper.answered("c9", false);
    say(ended("c1", "oh no", { isError: true }));
    expect(items()[0]).toMatchObject({ status: "error", tool: { isError: true } });
  });

  test("says so when another extension tried to change a call", () => {
    const { say, items } = start();
    const why = "Cannot assign to read only property 'command' of object '#<Object>'";
    say(call("c1"), ended("c1", why, { isError: true }));
    expect(items()[0]?.tool?.resultPreview).toContain("another pi extension tried to change this");
  });

  test("when pi dies, everything open ends", () => {
    const { mapper, say, keep, items } = start();
    say({ type: "agent_start" }, part("text_delta", 0, { delta: "half" }), call("c1"));
    keep(mapper.endAll());
    expect(outline(items())).toEqual(["assistant_text: half", "bash: ls [failed]"]);
    expect(mapper.isRunning).toBe(false);
  });

  test.each([
    ["read", { path: "/work/a.txt" }, "read", "Read a.txt", undefined],
    ["read", { path: "/etc/hosts" }, "read", "Read /etc/hosts", undefined],
    ["write", { path: "src/b.ts" }, "edit", "Write src/b.ts", undefined],
    ["grep", { pattern: "pear", path: "src" }, "search", "Search for pear", "src"],
    ["find", { pattern: "*.ts" }, "search", "Search for *.ts", undefined],
    ["ls", {}, "search", "List .", undefined],
    ["bash", {}, "bash", "bash", undefined],
    ["edit", { path: 4 }, "edit", "edit", undefined],
    ["web_search", { q: "x" }, "web", "web_search", '{"q":"x"}'],
    ["mcp__docs__fetch", {}, "mcp", "mcp__docs__fetch", undefined],
    ["todo", null, "other", "todo", undefined],
  ])("%s %j is described", (rawName, args, name, title, subtitle) => {
    const tool = describeTool("c1", rawName, args, "/work");
    expect(tool).toMatchObject({ callId: "c1", rawName, name, title });
    expect(tool.subtitle).toBe(subtitle);
  });
});

describe("news", () => {
  test.each([
    [{ type: "session_info_changed", name: "Shop" }, { title: "Shop" }],
    [{ type: "thinking_level_changed", level: "low" }, { thinking: "low" }],
  ])("%j changes the session", (record, patch) => {
    const { say, patches } = start();
    say(record);
    expect(patches()).toEqual([patch]);
  });

  test.each([
    [{ type: "compaction_end", aborted: false }, "warn", "could not shorten"],
    [{ type: "extension_error", error: "oops" }, "warn", "oops"],
    [
      { type: "extension_ui_request", method: "notify", notifyType: "error", message: "bad" },
      "error",
      "bad",
    ],
    [
      { type: "extension_ui_request", method: "notify", notifyType: "warning", message: "hm" },
      "warn",
      "hm",
    ],
  ])("%j is shown", (record, severity, said) => {
    const { say, items } = start();
    say(record);
    expect(items()).toMatchObject([
      { kind: "notice", notice: { severity, text: expect.stringContaining(said) } },
    ]);
  });

  test.each([
    { type: "compaction_end", aborted: true },
    { type: "session_info_changed" },
    { type: "thinking_level_changed" },
    { type: "extension_ui_request", method: "notify", message: "hi" },
    { type: "extension_ui_request", method: "setStatus", statusText: "hi" },
    { type: "something_new" },
  ])("%j is not", (record) => {
    const { say, events } = start();
    say(record);
    expect(events).toEqual([]);
  });
});

test("usage and state become patches, without what pi doesn't know", () => {
  const contextUsage = { tokens: 1012, contextWindow: 2000, percent: 50.6 };
  expect(usagePatch({ cost: 0.5, contextUsage })).toEqual({
    ...{ costUsd: 0.5, contextTokens: 1012, contextPct: 50.6 },
  });
  expect(usagePatch({ cost: 0, contextUsage: { tokens: null, percent: null } })).toEqual({
    costUsd: 0,
  });
  expect(usagePatch({ contextUsage: { percent: 120 } })).toEqual({ contextPct: 100 });
  expect(usagePatch(undefined)).toEqual({});
  const model = { provider: "local", id: "a/b:free", name: "Model B" };
  expect(statePatch({ model, thinkingLevel: "low" })).toEqual({
    ...{ model: "local/a/b:free", modelDisplay: "Model B", thinking: "low" },
  });
  expect(statePatch({ model: { provider: "local", id: "b" } })).toEqual({
    ...{ model: "local/b", modelDisplay: "b" },
  });
  expect(statePatch(null)).toEqual({});
});

test("paths are short inside the project only", () => {
  const paths = ["a/b", "/work/a/b", "/work", "../x", "/workshop/x", "..a"];
  expect(paths.map((path) => showPath(path, "/work"))).toEqual([
    ...["a/b", "a/b", ".", "/x", "/workshop/x", "..a"],
  ]);
});

test("property: nothing that pi could send makes it fail, and all cards end", () => {
  const types = [
    ...["agent_start", "message_start", "message_update", "message_end", "tool_execution_start"],
    ...["tool_execution_update", "tool_execution_end", "agent_settled", "queue_update"],
    ...["response", "extension_ui_request", "compaction_end", "auto_retry_start"],
  ];
  const part = fc.record(
    {
      type: fc.constantFrom("text_delta", "text_end", "thinking_delta", "toolcall_end", "text"),
      contentIndex: fc.oneof(fc.nat(2), fc.anything()),
      delta: fc.oneof(fc.string(), fc.anything()),
      content: fc.anything(),
      toolCall: fc.record({ id: fc.constantFrom("c1", "c2"), name: fc.string() }),
      role: fc.constantFrom("user", "assistant", "system"),
    },
    { requiredKeys: [] },
  );
  const anyRecord = fc.record(
    {
      type: fc.constantFrom(...types),
      toolCallId: fc.oneof(fc.constantFrom("c1", "c2"), fc.anything()),
      toolName: fc.oneof(fc.string(), fc.anything()),
      args: fc.anything(),
      message: fc.oneof(part, fc.anything()),
      assistantMessageEvent: part,
      result: fc.anything(),
      steering: fc.anything(),
      data: fc.anything(),
    },
    { requiredKeys: ["type"] },
  );
  fc.assert(
    fc.property(fc.array(fc.oneof(anyRecord, fc.anything())), (records) => {
      const { mapper, keep, items } = start();
      for (const each of records) keep(mapper.read(each));
      keep(mapper.endAll());
      expect(items().filter(({ status }) => status === "streaming")).toEqual([]);
    }),
  );
});
