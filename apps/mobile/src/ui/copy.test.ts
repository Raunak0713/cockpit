import { describe, expect, test } from "bun:test";
import type { Approval, Session, TimelineItem } from "@cockpit/protocol";
import { APPROVAL_RISKS } from "@cockpit/protocol";
import * as fc from "fast-check";
import { findMockApproval, mockApproval, mockRiskyApproval } from "../state/mock.ts";
import {
  ALLOW_GUARD_MS,
  allowIsReady,
  askText,
  canAlwaysAllow,
  chatContext,
  connectionText,
  deleteText,
  effortOf,
  formatDuration,
  inboxHeadline,
  inboxTop,
  isHighRisk,
  needsValue,
  openLabel,
  outboxText,
  outcomeText,
  plural,
  riskText,
  sessionLine,
  shortModel,
  sortedRisks,
  startLabel,
  toolSummary,
} from "./copy.ts";

const session: Session = {
  id: "s",
  agent: "pi",
  nativeId: "n",
  title: "t",
  repo: { id: "r", name: "crypt", path: "~/crypt", branch: "main" },
  cwd: "~/crypt",
  status: "running",
  unread: false,
  createdAt: 1,
  updatedAt: 1,
};

describe("connection", () => {
  test("is live only once everything is loaded", () => {
    expect(connectionText("live", true)).toBe("Live");
    expect(connectionText("live", false)).toBe("Loading");
  });

  test.each([
    ["connecting", "Connecting"],
    ["reconnecting", "Reconnecting"],
    ["offline", "Offline"],
    ["unpaired", "Not paired"],
  ] as const)("%s is shown in words", (status, shown) => {
    expect(connectionText(status, true)).toBe(shown);
  });

  test("the top of the inbox doesn't say that all is quiet before it knows", () => {
    const counts = { needsYou: 0, running: 0, agentsReady: 1 };
    const top = (status: Parameters<typeof connectionText>[0], hasLoaded: boolean) =>
      inboxTop({ status, hasLoaded, macName: "My Mac" }, counts);
    expect(top("live", true)).toEqual(inboxHeadline(counts));
    expect(top("reconnecting", true).detail).toBe("From before the connection was lost");
    expect(top("offline", true)).toEqual({
      title: "Can't reach your Mac",
      detail: "This is what it said last",
    });
    expect(top("live", false)).toEqual({ title: "Connecting", detail: "Looking for My Mac" });
    expect(top("offline", false).title).toBe("Can't reach your Mac");
  });
});

test.each([
  [undefined, "This request is no longer waiting"],
  [{ status: "expired" }, "The time to answer has passed"],
  [{ status: "cancelled" }, "The agent no longer needs an answer"],
  [
    { status: "resolved", resolution: { decision: "allow_always", by: "phone", at: 1 } },
    "This was allowed",
  ],
  [{ status: "resolved", resolution: { decision: "deny", by: "phone", at: 1 } }, "This was denied"],
  [{ status: "resolved" }, "This was denied"],
] as const)("a closed request %j says what became of it", (approval, shown) => {
  expect(outcomeText(approval && { kind: "command", ...approval })).toBe(shown);
});

test("a message on its way says how it is doing", () => {
  const shown = (state: Parameters<typeof outboxText>[0]["state"], problem?: string) =>
    outboxText({ state, disposition: "steer", problem });
  expect(shown("sending")).toBe("Sending…");
  expect(shown("waiting")).toBe("Will be sent when your Mac is back");
  expect(shown("sent")).toBe("The agent reads this next");
  expect(outboxText({ state: "sent", disposition: "follow_up" })).toBe("Comes after this run");
  expect(shown("failed", "No agent.")).toBe("No agent.");
  expect(shown("unsure")).toBe("Something went wrong.");
});

test("a question is answered, not allowed", () => {
  const approval: Pick<Approval, "kind" | "risk"> = { kind: "select", risk: [] };
  expect(openLabel(approval)).toBe("Answer");
  expect(openLabel({ ...approval, risk: ["destructive"] })).toBe("Review first");
  expect(openLabel({ ...approval, kind: "command" })).toBe("Review first");
  const closed = (decision: "allow_once" | "deny") =>
    outcomeText({
      ...{ kind: "input", status: "resolved" },
      resolution: { decision, by: "phone", at: 1 },
    });
  expect(closed("allow_once")).toBe("This was answered");
  expect(closed("deny")).toBe("This was not answered");
});

test("only choices and texts need more than a yes", () => {
  const kinds = ["command", "file_change", "permissions", "confirm"] as const;
  const open = ["select", "input", "editor", "question"] as const;
  expect(kinds.filter((kind) => needsValue({ kind }))).toEqual([]);
  expect(open.filter((kind) => needsValue({ kind }))).toEqual([...open]);
});

describe("inbox headline", () => {
  test("puts what waits on you first", () => {
    expect(inboxHeadline({ needsYou: 1, running: 2, agentsReady: 3 })).toEqual({
      title: "1 waiting on you",
      detail: "2 still running · 3 agents ready",
    });
    expect(inboxHeadline({ needsYou: 2, running: 0, agentsReady: 1 })).toEqual({
      title: "2 waiting on you",
      detail: "1 agent ready",
    });
  });

  test("says so when nothing needs you", () => {
    expect(inboxHeadline({ needsYou: 0, running: 2, agentsReady: 3 })).toEqual({
      title: "2 running",
      detail: "Nothing needs you · 3 agents ready",
    });
    expect(inboxHeadline({ needsYou: 0, running: 0, agentsReady: 0 })).toEqual({
      title: "All quiet",
      detail: "Nothing needs you · No agents ready",
    });
  });

  test("plural handles one, many and irregular words", () => {
    expect(plural(1, "file")).toBe("1 file");
    expect(plural(0, "file")).toBe("0 files");
    expect(plural(2, "reply", "replies")).toBe("2 replies");
  });
});

describe("approval risk", () => {
  test("every risk has its own plain sentence", () => {
    const texts = APPROVAL_RISKS.map(riskText);
    expect(new Set(texts).size).toBe(APPROVAL_RISKS.length);
    for (const text of texts) expect(text).not.toContain("_");
  });

  test("the most serious risk comes first and nothing is lost", () => {
    expect(sortedRisks({ risk: ["runs_command", "network", "destructive"] })).toEqual([
      "destructive",
      "network",
      "runs_command",
    ]);
    fc.assert(
      fc.property(fc.uniqueArray(fc.constantFrom(...APPROVAL_RISKS)), (risk) => {
        expect(sortedRisks({ risk }).sort()).toEqual([...risk].sort());
      }),
    );
  });

  test("destructive and unreadable requests are high risk, however they are marked", () => {
    expect(isHighRisk({ risk: ["runs_command"] })).toBe(false);
    expect(isHighRisk({ risk: ["network", "outside_repo", "writes_files"] })).toBe(false);
    expect(isHighRisk({ risk: ["opaque"] })).toBe(true);
    expect(isHighRisk({ risk: ["destructive"] })).toBe(true);
    expect(isHighRisk({ risk: [], destructive: true })).toBe(true);
  });

  test("always is offered only when allowed, and never for high risk", () => {
    expect(canAlwaysAllow({ risk: ["runs_command"], allowAlways: true })).toBe(true);
    expect(canAlwaysAllow({ risk: ["runs_command"] })).toBe(false);
    expect(canAlwaysAllow({ risk: ["opaque"], allowAlways: true })).toBe(false);
    expect(canAlwaysAllow({ risk: [], allowAlways: true, destructive: true })).toBe(false);
  });

  test("allow ignores taps until the guard time has passed", () => {
    expect(allowIsReady(1_000, 1_000)).toBe(false);
    expect(allowIsReady(1_000, 1_000 + ALLOW_GUARD_MS - 1)).toBe(false);
    expect(allowIsReady(1_000, 1_000 + ALLOW_GUARD_MS)).toBe(true);
  });

  test("the request line names the agent and what it wants", () => {
    const ask = (kind: Approval["kind"]) => askText({ agent: "codex", kind });
    expect(ask("command")).toBe("Codex wants to run a command");
    expect(ask("file_change")).toBe("Codex wants to change files");
    expect(ask("permissions")).toBe("Codex wants more access");
    expect(ask("select")).toBe("Codex has a question");
  });

  test("sample requests cover both levels and unknown ids find nothing", () => {
    expect(isHighRisk(mockApproval)).toBe(false);
    expect(isHighRisk(mockRiskyApproval)).toBe(true);
    expect(findMockApproval("a_migrate")).toBe(mockApproval);
    expect(findMockApproval("a_force_push")).toBe(mockRiskyApproval);
    expect(findMockApproval("gone")).toBeUndefined();
    expect(findMockApproval(undefined)).toBeUndefined();
  });
});

describe("session text", () => {
  test("durations stay short", () => {
    expect(formatDuration(42)).toBe("42ms");
    expect(formatDuration(-5)).toBe("0ms");
    expect(formatDuration(1_000)).toBe("1s");
    expect(formatDuration(1_240)).toBe("1.2s");
    expect(formatDuration(14_300)).toBe("14s");
    expect(formatDuration(59_700)).toBe("1m 0s");
    expect(formatDuration(134_000)).toBe("2m 14s");
  });

  test("the row line says where, then what", () => {
    expect(sessionLine({ ...session, lastLine: "Editing" })).toBe("crypt · Editing");
    expect(sessionLine({ ...session, lastLine: "Editing", error: "Lost" })).toBe("crypt · Lost");
    expect(sessionLine({ ...session, lastLine: "Editing", pendingApprovalId: "a" })).toBe(
      "crypt · Waiting for your answer",
    );
    expect(sessionLine({ ...session, repo: undefined })).toBe("No activity yet");
  });

  test("the header line leaves out what is not known", () => {
    expect(chatContext(session)).toBe("crypt · main");
    expect(chatContext({ ...session, model: "m", contextPct: 12.4 })).toBe(
      "crypt · main · 12% context",
    );
    expect(chatContext({ ...session, repo: undefined, cwd: "/code/shop/" })).toBe("shop");
    expect(chatContext({ ...session, repo: undefined, cwd: "/" })).toBe("/");
    expect(chatContext({ ...session, repo: undefined, title: "shop", cwd: "/shop" })).toBe("");
  });

  test("the effort is only there if the model thinks", () => {
    expect(effortOf(session)).toBeUndefined();
    expect(effortOf({ ...session, thinking: "off" })).toBeUndefined();
    expect(effortOf({ ...session, thinking: "max" })).toBe("Max");
  });

  test("a short model name has no note at its end", () => {
    expect(shortModel("DeepSeek V4.1 Flash (Free)")).toBe("DeepSeek V4.1 Flash");
    expect(shortModel("Opus (new) 5")).toBe("Opus (new) 5");
    expect(shortModel("(Free)")).toBe("(Free)");
  });

  test("the start button says what will start", () => {
    expect(startLabel("pi", "crypt")).toBe("Start pi in crypt");
    expect(startLabel("claude", "payments")).toBe("Start Claude in payments");
  });
});

describe("tool summary", () => {
  const item: TimelineItem = {
    id: "i",
    sessionId: "s",
    seq: 1,
    kind: "tool_call",
    createdAt: 1,
    status: "done",
    durationMs: 1_200,
    tool: { callId: "c", name: "test", title: "Ran bun test", subtitle: "bun test --bail" },
  };

  test("shows time when done, nothing while running", () => {
    expect(toolSummary(item)).toEqual({
      title: "Ran bun test",
      detail: "bun test --bail",
      meta: "1.2s",
      failed: false,
      done: true,
    });
    expect(toolSummary({ ...item, status: "streaming" }).meta).toBe("");
    expect(toolSummary({ ...item, durationMs: undefined }).meta).toBe("");
    // Nobody needs to know that it took 24 milliseconds.
    expect(toolSummary({ ...item, durationMs: 999 }).meta).toBe("");
    expect(toolSummary({ ...item, durationMs: 1_000 }).meta).toBe("1s");
  });

  test("failure wins over time, from the item or from the tool", () => {
    expect(toolSummary({ ...item, status: "error" })).toMatchObject({
      meta: "Failed",
      failed: true,
    });
    const tool = { callId: "c", name: "test" as const, title: "Ran bun test", isError: true };
    expect(toolSummary({ ...item, tool }).failed).toBe(true);
  });

  test("regression: a denied or stopped step looks neither done nor failed", () => {
    const tool = { callId: "c", name: "bash", title: "sleep" };
    const denied = { ...item, tool: { ...tool, outcome: "denied" } } as const;
    expect(toolSummary(denied)).toMatchObject({ meta: "Denied", failed: false, done: false });
    const stopped = { ...item, status: "error", tool: { ...tool, outcome: "stopped" } } as const;
    expect(toolSummary(stopped)).toMatchObject({ meta: "Stopped", failed: false, done: false });
    expect(toolSummary(item).done).toBe(true);
    expect(toolSummary({ ...item, status: "error" }).done).toBe(false);
  });

  test("regression: changed files without a tool are not called a tool call", () => {
    const file = { path: "src/a.ts", additions: 1, deletions: 0 };
    const title = (...files: Array<typeof file>) =>
      toolSummary({ ...item, tool: undefined, diff: { files } }).title;
    expect(title(file)).toBe("Changed a.ts");
    expect(title(file, { ...file, path: "b.ts" })).toBe("Changed 2 files");
  });

  test("a diff replaces the subtitle, and a missing tool still has a title", () => {
    const diff = { files: [{ path: "a.ts", additions: 1, deletions: 0 }] };
    expect(toolSummary({ ...item, diff }).detail).toBeUndefined();
    expect(toolSummary({ ...item, tool: undefined }).title).toBe("Tool call");
  });
});

test("the question before deleting says what goes, what stops and what stays", () => {
  const idle = { ...session, title: "Fix it", cwd: "/code/shop", status: "idle" } as const;
  const gone = '"Fix it" will be deleted for good, here and on your Mac.';
  const kept = "Files in shop stay as they are.";
  expect(deleteText(idle)).toBe(`${gone} ${kept}`);
  for (const status of ["running", "needs_you"] as const) {
    const stops = "pi is still working on it and will be stopped.";
    expect(deleteText({ ...idle, status })).toBe(`${gone} ${stops} ${kept}`);
  }
  expect(deleteText({ ...idle, title: "", cwd: "/" })).toContain('"Untitled session"');
});
