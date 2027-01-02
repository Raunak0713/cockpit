import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import {
  APPROVAL_DECISIONS,
  APPROVAL_KINDS,
  APPROVAL_RISKS,
  APPROVAL_STATUSES,
  DISPOSITIONS,
  ITEM_KINDS,
  isAgentHealth,
  isAgentKind,
  isApproval,
  isApprovalResolution,
  isCreateSessionInput,
  isDaemonEvent,
  isHello,
  isItemKind,
  isRepo,
  isResolutionBy,
  isResync,
  isSendMessageInput,
  isServerFrame,
  isSession,
  isSessionStatus,
  isTimelineItem,
  RESOLUTION_BY,
  SESSION_STATUSES,
} from "../src/guards.ts";
import type {
  AgentHealth,
  AgentKind,
  Approval,
  ApprovalResolution,
  Session,
  TimelineItem,
} from "../src/types.ts";

const health: AgentHealth = { available: true, version: "1.0.0" };

const session: Session = {
  id: "s_abc",
  agent: "pi",
  nativeId: "native_1",
  title: "Fix auth",
  cwd: "/Users/dev/Documents/Code/crypt",
  status: "idle",
  unread: false,
  createdAt: 1,
  updatedAt: 2,
  model: "claude-fable-5",
  thinking: "high",
  contextPct: 12,
  costUsd: 0.14,
};

const item: TimelineItem = {
  id: "i_1",
  sessionId: "s_abc",
  seq: 3,
  kind: "assistant_text",
  createdAt: 4,
  status: "streaming",
  text: "Hello",
};

const approval: Approval = {
  id: "a_1",
  sessionId: "s_abc",
  agent: "pi",
  createdAt: 5,
  kind: "command",
  title: "Run tests?",
  command: "bun test",
  risk: ["runs_command"],
  status: "pending",
};

const resolution: ApprovalResolution = {
  decision: "allow_once",
  by: "phone",
  at: 10,
};

const hello = {
  type: "hello",
  seq: 1,
  daemon: { id: "d_abc", name: "MacBook", version: "0.1.0" },
  agents: { pi: health, codex: health, claude: health },
  time: 123,
};

function clone<T>(v: T): T {
  return structuredClone(v);
}

describe("guards (O.1 P01–P17)", () => {
  test("P01 accepts a valid session_upsert event", () => {
    expect(isDaemonEvent({ seq: 1, type: "session_upsert", session })).toBe(true);
  });

  test("P02 rejects session_upsert with missing session.id", () => {
    const broken = { ...session, id: undefined };
    expect(isDaemonEvent({ seq: 1, type: "session_upsert", session: broken })).toBe(false);
    expect(isSession(broken)).toBe(false);
  });

  test("P03 rejects session status outside the enum", () => {
    expect(isSessionStatus("running")).toBe(true);
    expect(isSessionStatus("paused")).toBe(false);
    expect(
      isDaemonEvent({ seq: 1, type: "session_status", sessionId: "s_1", status: "paused" }),
    ).toBe(false);
    expect(isSession({ ...session, status: "paused" })).toBe(false);
  });

  test("P04 accepts every TimelineItem kind", () => {
    expect(ITEM_KINDS.length).toBe(10);
    for (const kind of ITEM_KINDS) {
      expect(isItemKind(kind)).toBe(true);
      expect(isTimelineItem({ ...item, kind })).toBe(true);
      expect(isDaemonEvent({ seq: 1, type: "item_start", item: { ...item, kind } })).toBe(true);
      expect(isDaemonEvent({ seq: 1, type: "item_end", item: { ...item, kind } })).toBe(true);
    }
  });

  test("P05 rejects timeline item with unknown kind", () => {
    expect(isItemKind("mystery")).toBe(false);
    expect(isTimelineItem({ ...item, kind: "mystery" })).toBe(false);
    expect(isDaemonEvent({ seq: 1, type: "item_start", item: { ...item, kind: "mystery" } })).toBe(
      false,
    );
  });

  test("P06 accepts approval_request for every approval kind", () => {
    expect(APPROVAL_KINDS.length).toBe(8);
    for (const kind of APPROVAL_KINDS) {
      const a = { ...approval, kind };
      expect(isApproval(a)).toBe(true);
      expect(isDaemonEvent({ seq: 1, type: "approval_request", approval: a })).toBe(true);
    }
  });

  test("P07 rejects approval with invalid risk entry", () => {
    expect(APPROVAL_RISKS.length).toBe(6);
    expect(isApproval({ ...approval, risk: ["bogus"] })).toBe(false);
    expect(isApproval({ ...approval, risk: "runs_command" })).toBe(false);
  });

  test("P08 rejects approval with invalid status", () => {
    expect(APPROVAL_STATUSES.length).toBe(4);
    for (const status of APPROVAL_STATUSES) {
      expect(isApproval({ ...approval, status })).toBe(true);
    }
    expect(isApproval({ ...approval, status: "done" })).toBe(false);
  });

  test("P09 accepts approval_resolved with each decision value", () => {
    for (const decision of APPROVAL_DECISIONS) {
      const frame = {
        seq: 2,
        type: "approval_resolved",
        approvalId: "a_1",
        sessionId: "s_abc",
        resolution: { ...resolution, decision },
      };
      expect(isDaemonEvent(frame)).toBe(true);
    }
    expect(
      isDaemonEvent({
        seq: 2,
        type: "approval_resolved",
        approvalId: "a_1",
        sessionId: "s_abc",
        resolution: { ...resolution, decision: "maybe" },
      }),
    ).toBe(false);
  });

  test("P10 rejects resolution with missing by or at", () => {
    expect(isApprovalResolution({ decision: "allow_once", at: 1 })).toBe(false);
    expect(isApprovalResolution({ decision: "allow_once", by: "phone" })).toBe(false);
    expect(isApprovalResolution({ decision: "allow_once", by: "robot", at: 1 })).toBe(false);
    expect(isApprovalResolution({ ...resolution })).toBe(true);
  });

  test("P11 accepts item_delta on channels text and thinking", () => {
    for (const channel of ["text", "thinking"]) {
      expect(
        isDaemonEvent({
          seq: 4,
          type: "item_delta",
          sessionId: "s_abc",
          itemId: "i_1",
          delta: "chunk",
          channel,
        }),
      ).toBe(true);
    }
  });

  test("P12 rejects item_delta with unknown channel or non-string delta", () => {
    const base = { seq: 4, type: "item_delta", sessionId: "s", itemId: "i", delta: "x" };
    expect(isDaemonEvent({ ...base, channel: "audio" })).toBe(false);
    expect(isDaemonEvent({ ...base, channel: "text", delta: 5 })).toBe(false);
    expect(isDaemonEvent({ ...base, channel: "text", delta: undefined })).toBe(false);
  });

  test("P13 accepts hello, heartbeat, resync and daemon_status", () => {
    expect(isDaemonEvent(hello)).toBe(true);
    expect(isHello(hello)).toBe(true);
    expect(isDaemonEvent({ seq: 1, type: "heartbeat", at: 123 })).toBe(true);
    expect(isDaemonEvent({ type: "resync", fromSeq: 100 })).toBe(true);
    expect(isResync({ type: "resync", fromSeq: 100, reason: "buffer_overflow" })).toBe(true);
    expect(isResync({ type: "resync", fromSeq: "100" })).toBe(false);
    expect(
      isDaemonEvent({
        seq: 1,
        type: "daemon_status",
        connected: true,
        agents: { pi: health, codex: health, claude: health },
      }),
    ).toBe(true);
    expect(isHello({ ...hello, agents: { pi: health, codex: health } })).toBe(false);
    expect(isServerFrame(hello)).toBe(true);
    expect(isServerFrame({ type: "resync", fromSeq: 0 })).toBe(true);
  });

  test("P14 ignores (does not throw on) unknown event type", () => {
    const frame = { seq: 9, type: "future_event_from_v2", payload: { whatever: true } };
    expect(() => isDaemonEvent(frame)).not.toThrow();
    expect(isDaemonEvent(frame)).toBe(true);
    expect(() => isDaemonEvent({ seq: 9, type: "" })).not.toThrow();
    expect(isDaemonEvent({ seq: 9, type: "" })).toBe(false);
  });

  test("P15 rejects non-object, null, array and string frames", () => {
    for (const v of [null, undefined, 42, "frame", ["seq", 1], true]) {
      expect(isDaemonEvent(v)).toBe(false);
    }
    expect(isServerFrame(null)).toBe(false);
  });

  test("P16 rejects numbers where strings expected and vice versa (type totality)", () => {
    expect(isDaemonEvent({ seq: "1", type: "heartbeat", at: 1 })).toBe(false);
    expect(isDaemonEvent({ seq: 1, type: "session_status", sessionId: 5, status: "idle" })).toBe(
      false,
    );
    expect(isDaemonEvent({ seq: 1, type: "heartbeat", at: "now" })).toBe(false);
    expect(isDaemonEvent({ seq: 1, type: "session_removed", sessionId: 99 })).toBe(false);
    expect(isDaemonEvent({ seq: 1, type: "daemon_status", connected: "yes", agents: {} })).toBe(
      false,
    );
  });

  test("P17 treats optional fields missing as absent without failing", () => {
    const minimal: Session = {
      id: "s_1",
      agent: "codex",
      nativeId: "t_1",
      title: "",
      cwd: "/tmp",
      status: "connecting",
      unread: true,
      createdAt: 1,
      updatedAt: 1,
    };
    expect(isSession(minimal)).toBe(true);
    expect(isDaemonEvent({ seq: 1, type: "session_patch", sessionId: "s_1", patch: {} })).toBe(
      true,
    );
    expect(
      isDaemonEvent({ seq: 1, type: "session_status", sessionId: "s_1", status: "idle" }),
    ).toBe(true);
    const minApproval = {
      id: "a_1",
      sessionId: "s_1",
      agent: "claude",
      createdAt: 1,
      kind: "confirm",
      title: "OK?",
      risk: [],
      status: "pending",
    };
    expect(isApproval(minApproval)).toBe(true);
  });

  test("P21 CreateSessionInput validates agent in {pi,codex,claude} only", () => {
    for (const agent of ["pi", "codex", "claude"] as AgentKind[]) {
      expect(isCreateSessionInput({ agent, cwd: "/tmp" })).toBe(true);
    }
    expect(isCreateSessionInput({ agent: "opencode", cwd: "/tmp" })).toBe(false);
    expect(isCreateSessionInput({ agent: "pi", cwd: "" })).toBe(false);
    expect(isCreateSessionInput({ agent: "pi", cwd: "/tmp", mode: "new" })).toBe(true);
    expect(isCreateSessionInput({ agent: "pi", cwd: "/tmp", mode: "resume" })).toBe(true);
    expect(isCreateSessionInput({ agent: "pi", cwd: "/tmp", mode: "fork" })).toBe(false);
    expect(
      isCreateSessionInput({ agent: "pi", cwd: "/tmp", images: [{ mime: "image/png" }] }),
    ).toBe(false);
    expect(
      isCreateSessionInput({
        agent: "pi",
        cwd: "/tmp",
        images: [{ mime: "image/png", base64: "AAAA" }],
      }),
    ).toBe(true);
  });

  test("P22 SendMessageInput disposition must be auto, steer or follow_up", () => {
    for (const disposition of ["auto", "steer", "follow_up"] as const) {
      expect(
        isSendMessageInput({
          sessionId: "s_1",
          clientMsgId: "cm_1",
          text: "hi",
          disposition,
        }),
      ).toBe(true);
    }
    expect(
      isSendMessageInput({
        sessionId: "s_1",
        clientMsgId: "cm_1",
        text: "hi",
        disposition: "queue",
      }),
    ).toBe(false);
    expect(
      isSendMessageInput({
        sessionId: "s_1",
        clientMsgId: "",
        text: "hi",
        disposition: "auto",
      }),
    ).toBe(false);
  });

  test("P23 ApprovalResolution decision enum is exhaustive", () => {
    expect(APPROVAL_DECISIONS.length).toBe(6);
    for (const d of APPROVAL_DECISIONS) {
      expect(isApprovalResolution({ decision: d, by: "daemon", at: 1 })).toBe(true);
    }
    expect(isApprovalResolution({ decision: "allow", by: "daemon", at: 1 })).toBe(false);
  });

  test("P24 every DaemonEvent variant carries a numeric seq (hello/resync are frames)", () => {
    const variants: unknown[] = [
      { seq: 1, type: "session_upsert", session },
      { seq: 1, type: "session_status", sessionId: "s_abc", status: "idle" },
      { seq: 1, type: "session_patch", sessionId: "s_abc", patch: {} },
      { seq: 1, type: "item_start", item },
      {
        seq: 1,
        type: "item_delta",
        sessionId: "s_abc",
        itemId: "i_1",
        delta: "a",
        channel: "text",
      },
      { seq: 1, type: "item_update", sessionId: "s_abc", itemId: "i_1", patch: {} },
      { seq: 1, type: "item_end", sessionId: "s_abc", itemId: "i_1", item },
      { seq: 1, type: "approval_request", approval },
      {
        seq: 1,
        type: "approval_resolved",
        approvalId: "a_1",
        sessionId: "s_abc",
        resolution,
      },
      { seq: 1, type: "session_removed", sessionId: "s_abc" },
      {
        seq: 1,
        type: "daemon_status",
        connected: true,
        agents: { pi: health, codex: health, claude: health },
      },
      { seq: 1, type: "heartbeat", at: 1 },
    ];
    for (const frame of variants) {
      expect(isDaemonEvent(frame)).toBe(true);
      const noSeq = { ...(frame as Record<string, unknown>), seq: undefined };
      expect(isDaemonEvent(noSeq)).toBe(false);
    }
  });

  test("isAgentKind accepts exactly the three agents", () => {
    expect(isAgentKind("pi")).toBe(true);
    expect(isAgentKind("codex")).toBe(true);
    expect(isAgentKind("claude")).toBe(true);
    expect(isAgentKind("opencode")).toBe(false);
    expect(isAgentKind(1)).toBe(false);
  });

  test("P25 property: mutating any required field type fails guard without throwing", () => {
    const base = { seq: 1, type: "approval_request", approval } as Record<string, unknown>;
    const badValues = [null, 42, "nope", true, [], {}, undefined];
    fc.assert(
      fc.property(
        fc.constantFrom("seq", "type", "approval"),
        fc.integer({ min: 0, max: 6 }),
        (key, badIdx) => {
          const mutated = clone(base);
          let value = badValues[badIdx];
          // Unknown string event types are intentionally tolerated (P14); types must be non-strings.
          if (key === "type" && typeof value === "string") value = 42;
          if (key === "seq" && typeof value === "number") value = "not-a-number";
          mutated[key] = value;
          expect(() => isDaemonEvent(mutated)).not.toThrow();
          expect(isDaemonEvent(mutated)).toBe(false);
        },
      ),
      { numRuns: 100 },
    );

    fc.assert(
      fc.property(fc.constantFrom("id", "agent", "createdAt", "status", "risk"), (key) => {
        const bad = key === "createdAt" ? "not-a-number" : 123;
        const mutated = { ...clone(approval), [key]: bad } as Record<string, unknown>;
        expect(() => isApproval(mutated)).not.toThrow();
        expect(isApproval(mutated)).toBe(false);
      }),
      { numRuns: 100 },
    );
  });
});

describe("guard edge cases (full branch coverage)", () => {
  test("isResolutionBy accepts only phone, daemon and timeout", () => {
    expect(isResolutionBy("phone")).toBe(true);
    expect(isResolutionBy("daemon")).toBe(true);
    expect(isResolutionBy("timeout")).toBe(true);
    expect(isResolutionBy("robot")).toBe(false);
    expect(isResolutionBy(1)).toBe(false);
  });

  test("isRepo validates shape", () => {
    expect(isRepo(null)).toBe(false);
    expect(isRepo("repo")).toBe(false);
    expect(isRepo({ id: "r_1", name: "crypt", path: "/tmp/crypt" })).toBe(true);
    expect(isRepo({ id: "r_1", name: "crypt", path: "/tmp/crypt", branch: "main" })).toBe(true);
    expect(isRepo({ id: "", name: "crypt", path: "/tmp/crypt" })).toBe(false);
    expect(isRepo({ id: "r_1", name: 1, path: "/tmp/crypt" })).toBe(false);
    expect(isRepo({ id: "r_1", name: "crypt", path: "/tmp/crypt", branch: 7 })).toBe(false);
    expect(isSession({ ...session, repo: { id: "r_1", name: "crypt", path: "/tmp" } })).toBe(true);
    expect(isSession({ ...session, repo: { id: "r_1" } })).toBe(false);
  });

  test("isAgentHealth validates optional fields", () => {
    expect(isAgentHealth(null)).toBe(false);
    expect(isAgentHealth({ version: "1" })).toBe(false);
    expect(isAgentHealth({ available: true, authed: true })).toBe(true);
    expect(isAgentHealth({ available: true, authed: false })).toBe(true);
    expect(isAgentHealth({ available: true, authed: "unknown" })).toBe(true);
    expect(isAgentHealth({ available: true, authed: "maybe" })).toBe(false);
    expect(isAgentHealth({ available: true, version: 1 })).toBe(false);
    expect(isAgentHealth({ available: true, path: 1 })).toBe(false);
    expect(isAgentHealth({ available: true, detail: 1 })).toBe(false);
  });

  test("isApproval validates all optional sections and rejects bad ones", () => {
    const full = {
      ...approval,
      message: "why",
      cwd: "/tmp",
      files: [{ path: "src/a.ts", additions: 1, deletions: 2 }],
      permissions: [{ resource: "/tmp", access: "write", detail: "repo" }],
      options: ["yes", "no"],
      placeholder: "type",
      prefill: "pre",
      destructive: true,
      timeoutMs: 5000,
      allowAlways: true,
      resolution,
    };
    expect(isApproval(full)).toBe(true);
    expect(isApproval({ ...approval, kind: "bogus" })).toBe(false);
    expect(isApproval({ ...approval, title: 1 })).toBe(false);
    expect(isApproval({ ...approval, message: 1 })).toBe(false);
    expect(isApproval({ ...approval, command: 1 })).toBe(false);
    expect(isApproval({ ...approval, cwd: 1 })).toBe(false);
    expect(isApproval({ ...approval, files: "nope" })).toBe(false);
    expect(isApproval({ ...approval, files: [null] })).toBe(false);
    expect(isApproval({ ...approval, files: [{ path: 1 }] })).toBe(false);
    expect(isApproval({ ...approval, files: [{ path: "a", diff: 1 }] })).toBe(false);
    expect(isApproval({ ...approval, files: [{ path: "a", diff: "+x" }] })).toBe(true);
    expect(isApproval({ ...approval, permissions: "nope" })).toBe(false);
    expect(isApproval({ ...approval, permissions: [null] })).toBe(false);
    expect(isApproval({ ...approval, permissions: [{ resource: "x" }] })).toBe(false);
    expect(isApproval({ ...approval, options: "nope" })).toBe(false);
    expect(isApproval({ ...approval, options: ["a", 1] })).toBe(false);
    expect(isApproval({ ...approval, placeholder: 1 })).toBe(false);
    expect(isApproval({ ...approval, prefill: 1 })).toBe(false);
    expect(isApproval({ ...approval, risk: "runs_command" })).toBe(false);
    expect(isApproval({ ...approval, destructive: "yes" })).toBe(false);
    expect(isApproval({ ...approval, timeoutMs: "5s" })).toBe(false);
    expect(isApproval({ ...approval, allowAlways: "yes" })).toBe(false);
    expect(isApproval({ ...approval, resolution: { decision: "allow_once" } })).toBe(false);
  });

  test("isTimelineItem validates status and payload sections", () => {
    const full = {
      ...item,
      durationMs: 12,
      tool: { callId: "c1", name: "edit", title: "Edited 1 file" },
      diff: { files: [{ path: "a.ts", additions: 1, deletions: 0 }] },
      image: { mime: "image/png", localPath: "/tmp/a.png" },
      notice: { code: "compacted", text: "Compacted", severity: "info" as const },
      approvalId: "a_1",
      turnId: "t_1",
    };
    expect(isTimelineItem(full)).toBe(true);
    expect(isTimelineItem({ ...item, status: "done" })).toBe(true);
    expect(isTimelineItem({ ...item, status: "error" })).toBe(true);
    expect(isTimelineItem({ ...item, status: "weird" })).toBe(false);
    expect(isTimelineItem({ ...item, text: 1 })).toBe(false);
    expect(isTimelineItem({ ...item, durationMs: "1s" })).toBe(false);
    expect(isTimelineItem({ ...item, tool: "nope" })).toBe(false);
    expect(isTimelineItem({ ...item, tool: { callId: 1, name: "edit", title: "x" } })).toBe(false);
    expect(isTimelineItem({ ...item, tool: { callId: "c", name: 1, title: "x" } })).toBe(false);
    expect(isTimelineItem({ ...item, tool: { callId: "c", name: "edit", title: 1 } })).toBe(false);
    const tool = { callId: "c", name: "edit", title: "x" };
    for (const outcome of ["denied", "stopped", undefined]) {
      expect(isTimelineItem({ ...item, tool: { ...tool, outcome } })).toBe(true);
    }
    expect(isTimelineItem({ ...item, tool: { ...tool, outcome: "lost" } })).toBe(false);
    expect(isTimelineItem({ ...item, diff: "nope" })).toBe(false);
    expect(isTimelineItem({ ...item, diff: { files: "nope" } })).toBe(false);
    expect(isTimelineItem({ ...item, image: "nope" })).toBe(false);
    expect(isTimelineItem({ ...item, image: { mime: 1 } })).toBe(false);
    expect(isTimelineItem({ ...item, notice: "nope" })).toBe(false);
    expect(isTimelineItem({ ...item, notice: { code: 1, text: "x", severity: "info" } })).toBe(
      false,
    );
    expect(isTimelineItem({ ...item, notice: { code: "x", text: 1, severity: "info" } })).toBe(
      false,
    );
    expect(isTimelineItem({ ...item, notice: { code: "x", text: "y", severity: "fatal" } })).toBe(
      false,
    );
    expect(isTimelineItem({ ...item, approvalId: 1 })).toBe(false);
    expect(isTimelineItem({ ...item, turnId: 1 })).toBe(false);
  });

  test("hello and daemon_status validate daemon and agents shapes", () => {
    expect(isHello({ ...hello, time: "now" })).toBe(false);
    expect(isHello({ ...hello, daemon: null })).toBe(false);
    expect(isHello({ ...hello, daemon: { id: "", name: "m", version: "1" } })).toBe(false);
    expect(isHello({ ...hello, daemon: { id: "d", name: 1, version: "1" } })).toBe(false);
    expect(isHello({ ...hello, agents: null })).toBe(false);
    expect(
      isHello({ ...hello, agents: { pi: health, codex: { available: "yes" }, claude: health } }),
    ).toBe(false);
    expect(isDaemonEvent({ seq: 1, type: "daemon_status", connected: true, agents: {} })).toBe(
      false,
    );
    expect(isDaemonEvent({ seq: 1, type: "daemon_status", connected: true, agents: "nope" })).toBe(
      false,
    );
    expect(isServerFrame({ seq: 1, type: "heartbeat", at: 1 })).toBe(true);
    expect(isServerFrame("nope")).toBe(false);
  });

  test("create/send inputs validate image arrays", () => {
    expect(isCreateSessionInput({ agent: "pi", cwd: "/tmp", images: "nope" })).toBe(false);
    expect(
      isCreateSessionInput({
        agent: "pi",
        cwd: "/tmp",
        images: [{ mime: "image/png", base64: 1 }],
      }),
    ).toBe(false);
    expect(
      isSendMessageInput({
        sessionId: "s",
        clientMsgId: "c",
        text: "hi",
        disposition: "auto",
        images: "nope",
      }),
    ).toBe(false);
    expect(
      isSendMessageInput({
        sessionId: "s",
        clientMsgId: "c",
        text: "hi",
        disposition: "auto",
        images: [null],
      }),
    ).toBe(false);
    expect(
      isSendMessageInput({
        sessionId: "s",
        clientMsgId: "c",
        text: "hi",
        disposition: "auto",
        images: [{ mime: "image/png", base64: "AA" }],
      }),
    ).toBe(true);
  });

  test("event variants reject missing payload fields", () => {
    expect(
      isDaemonEvent({ seq: 1, type: "item_update", sessionId: "s", itemId: 1, patch: {} }),
    ).toBe(false);
    expect(
      isDaemonEvent({ seq: 1, type: "item_update", sessionId: "s", itemId: "i", patch: 1 }),
    ).toBe(false);
    expect(
      isDaemonEvent({ seq: 1, type: "approval_resolved", approvalId: "a", sessionId: "s" }),
    ).toBe(false);
    expect(isDaemonEvent({ seq: 1, type: "heartbeat" })).toBe(false);
    expect(isDaemonEvent({ seq: 1, type: "session_patch", sessionId: "s", patch: 1 })).toBe(false);
  });
});

describe("protocol constant tables (literal contract)", () => {
  test("status, item, approval, risk, decision and disposition arrays are exact", () => {
    expect([...SESSION_STATUSES]).toEqual([
      "connecting",
      "idle",
      "running",
      "needs_you",
      "error",
      "closed",
    ]);
    expect([...ITEM_KINDS]).toEqual([
      "user_message",
      "assistant_text",
      "thinking",
      "tool_call",
      "diff",
      "image",
      "notice",
      "error",
      "approval",
      "turn_summary",
    ]);
    expect([...APPROVAL_KINDS]).toEqual([
      "command",
      "file_change",
      "permissions",
      "confirm",
      "select",
      "input",
      "editor",
      "question",
    ]);
    expect([...APPROVAL_RISKS]).toEqual([
      "runs_command",
      "writes_files",
      "network",
      "destructive",
      "outside_repo",
      "opaque",
    ]);
    expect([...APPROVAL_STATUSES]).toEqual(["pending", "resolved", "expired", "cancelled"]);
    expect([...APPROVAL_DECISIONS]).toEqual([
      "allow_once",
      "allow_always",
      "deny",
      "deny_with_message",
      "cancel",
      "expired",
    ]);
    expect([...RESOLUTION_BY]).toEqual(["phone", "daemon", "timeout"]);
    expect([...DISPOSITIONS]).toEqual(["auto", "steer", "follow_up"]);
  });

  test("every literal session status is accepted by isSessionStatus", () => {
    for (const s of ["connecting", "idle", "running", "needs_you", "error", "closed"]) {
      expect(isSessionStatus(s)).toBe(true);
    }
  });

  test("unknown event type passes only for non-empty strings; every known type still validates", () => {
    const known = [
      "session_upsert",
      "session_status",
      "session_patch",
      "item_start",
      "item_delta",
      "item_update",
      "item_end",
      "approval_request",
      "approval_resolved",
      "session_removed",
      "daemon_status",
      "heartbeat",
    ];
    for (const type of known) {
      expect(isDaemonEvent({ seq: 1, type })).toBe(false);
    }
  });
});
