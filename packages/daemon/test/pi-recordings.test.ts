import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { findSecretPatterns } from "../../../scripts/scrub-fixtures.ts";
import { APPROVAL_TITLE, STATUS_KEY } from "../extensions/cockpit-gate.ts";
import { SCENARIOS } from "../scripts/pi-scenarios.ts";
import type { PiRecord, RecordedLine } from "../scripts/record-pi.ts";

function load(name: string) {
  const text = readFileSync(resolve(import.meta.dir, `fixtures/pi/${name}.jsonl`), "utf8");
  const lines = text
    .trimEnd()
    .split("\n")
    .map((line) => JSON.parse(line) as RecordedLine);
  const records = (dir: RecordedLine["dir"], type: string) =>
    lines.filter((l) => l.dir === dir && l.msg.type === type).map((l) => l.msg);
  const out = (type: string) => records("out", type);
  return {
    text,
    lines,
    out,
    sent: (type: string) => records("in", type),
    streamed: out("message_update").map((m) => (m.assistantMessageEvent as PiRecord).type),
    /** How each of the agent's messages ended. */
    stops: out("message_end")
      .map((m) => m.message as PiRecord)
      .filter((m) => m.role === "assistant")
      .map((m) => m.stopReason),
    responses: (command: string) => out("response").filter((m) => m.command === command),
    approvals: out("extension_ui_request").filter((m) => m.title === APPROVAL_TITLE),
    indexOf: (match: (line: RecordedLine) => boolean) => lines.findIndex(match),
  };
}

describe("pi recordings (pi 1.2.0)", () => {
  test.each(SCENARIOS.map((s) => s.name))("%s parses, is clean and settles", (name) => {
    const { text, lines, out } = load(name);
    expect(text.endsWith("\n")).toBe(true);
    expect(findSecretPatterns(text)).toEqual([]);
    const times = lines.map((l) => l.t);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(out("agent_settled").length).toBeGreaterThan(0);
  });

  test("text has a streamed answer, the state and the usage", () => {
    const { streamed, stops, responses } = load("text");
    expect(streamed).toContain("text_delta");
    expect(stops).toEqual(["stop"]);
    expect(responses("get_state")[0]?.success).toBe(true);
    expect(responses("get_session_stats")[0]?.success).toBe(true);
  });

  test("thinking has streamed thinking and an answer", () => {
    const { streamed } = load("thinking");
    for (const kind of ["thinking_start", "thinking_delta", "thinking_end", "text_delta"]) {
      expect(streamed).toContain(kind);
    }
  });

  test("tools has a read, an edit, a write and a bash call, one of which fails", () => {
    const ends = load("tools").out("tool_execution_end");
    const names = ends.map((m) => m.toolName);
    for (const name of ["read", "edit", "write", "bash"]) expect(names).toContain(name);
    expect(ends.filter((m) => m.isError).map((m) => m.toolName)).toEqual(["bash"]);
  });

  test("approve asks first, then runs", () => {
    const { approvals, out, sent, indexOf } = load("approve");
    expect(out("extension_ui_request").map((m) => m.statusKey)).toContain(STATUS_KEY);
    expect(approvals.length).toBe(1);
    const details = JSON.parse(String(approvals[0]?.placeholder));
    expect(details.toolName).toBe("write");
    expect(details.toolCallId).toBe(out("tool_execution_start")[0]?.toolCallId);
    expect(sent("extension_ui_response")[0]?.id).toBe(approvals[0]?.id);
    expect(out("tool_execution_end")[0]?.isError).toBe(false);
    expect(indexOf((l) => l.msg.type === "extension_ui_response")).toBeLessThan(
      indexOf((l) => l.msg.type === "tool_execution_end"),
    );
  });

  test("deny blocks the call and passes the message on", () => {
    const end = load("deny").out("tool_execution_end")[0];
    expect(end?.isError).toBe(true);
    expect(JSON.stringify(end?.result)).toContain("Not now. Leave the folder as it is and stop.");
  });

  test("steer queues one message of each kind, and both are used", () => {
    const { out, lines } = load("steer");
    const queues = out("queue_update").map((m) => [m.steering, m.followUp]);
    expect(queues).toContainEqual([
      ["Also say the word mango in your answer."],
      ["Now say only the word pear."],
    ]);
    expect(queues.at(-1)).toEqual([[], []]);
    const users = lines.filter(
      (l) => l.msg.type === "message_end" && (l.msg.message as PiRecord).role === "user",
    );
    expect(users.length).toBe(3);
  });

  test("stop covers an open approval and a streaming answer, and settles both times", () => {
    const { approvals, stops, sent, out, responses } = load("stop");
    expect(approvals.length).toBe(1);
    expect(sent("extension_ui_response")).toEqual([]);
    expect(out("tool_execution_end").map((m) => m.isError)).toEqual([true]);
    expect(stops.at(-1)).toBe("aborted");
    expect(responses("abort").map((m) => m.success)).toEqual([true, true]);
    expect(out("agent_settled").length).toBe(2);
  });

  test("error has an unknown model and a refused key", () => {
    const { responses, stops, text } = load("error");
    expect(responses("set_model")[0]?.success).toBe(false);
    expect(stops).toEqual(["error"]);
    expect(text).toContain("401");
  });

  test("compact has a manual compaction, and the conversation goes on", () => {
    const { out, responses, indexOf, lines } = load("compact");
    expect(out("compaction_start").length).toBe(1);
    expect(out("compaction_end")[0]?.reason).toBe("manual");
    expect(responses("compact")[0]?.success).toBe(true);
    const compacted = indexOf((l) => l.msg.type === "compaction_end");
    expect(lines.slice(compacted).some((l) => l.msg.type === "agent_settled")).toBe(true);
  });

  test("entries after a known one exclude everything before it", () => {
    const [all, since, unknown] = load("entries").responses("get_entries");
    const ids = (r: PiRecord | undefined) => {
      const data = r?.data as { entries: PiRecord[] } | undefined;
      return data?.entries.map((e) => e.id) ?? [];
    };
    expect(ids(all).length).toBeGreaterThan(0);
    expect(ids(since).length).toBeGreaterThan(0);
    expect(ids(since).filter((id) => ids(all).includes(id))).toEqual([]);
    expect(unknown?.success).toBe(false);
  });
});
