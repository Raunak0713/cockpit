import { describe, expect, test } from "bun:test";
import type { Approval, DaemonEvent, Session, TimelineItem } from "@cockpit/protocol";
import { buildMockEvents, mockApproval } from "./mock.ts";
import {
  applyEvent,
  applyEvents,
  inboxSections,
  initialState,
  pendingApprovalForSession,
  sessionItems,
  unreadCount,
} from "./reducer.ts";

const baseSession = (over: Partial<Session> = {}): Session => ({
  id: "s_1",
  agent: "pi",
  nativeId: "n1",
  title: "Session",
  cwd: "/repo",
  status: "idle",
  unread: false,
  createdAt: 1,
  updatedAt: 1,
  ...over,
});

const baseItem = (over: Partial<TimelineItem> = {}): TimelineItem => ({
  id: "i_1",
  sessionId: "s_1",
  seq: 1,
  kind: "assistant_text",
  createdAt: 1,
  status: "streaming",
  text: "",
  ...over,
});

const baseApproval = (over: Partial<Approval> = {}): Approval => ({
  id: "a_1",
  sessionId: "s_1",
  agent: "pi",
  createdAt: 5,
  kind: "command",
  title: "Run?",
  command: "bun test",
  risk: ["runs_command"],
  status: "pending",
  ...over,
});

const agents = {
  pi: { available: true },
  codex: { available: true },
  claude: { available: false },
};

describe("reducer", () => {
  test("session upsert, status and patch mutate immutably", () => {
    const s0 = initialState();
    expect(s0.connected).toBe(false);
    const s1 = applyEvent(s0, {
      seq: 1,
      type: "session_upsert",
      session: baseSession({ id: "s_1" }),
    });
    expect(s1.sessions.s_1?.title).toBe("Session");
    expect(s0.sessions).toEqual({});
    expect(s1.lastSeq).toBe(1);

    const s2 = applyEvent(s1, {
      seq: 2,
      type: "session_status",
      sessionId: "s_1",
      status: "running",
      lastLine: "Editing",
    });
    expect(s2.sessions.s_1?.status).toBe("running");
    expect(s2.sessions.s_1?.lastLine).toBe("Editing");

    const s3 = applyEvent(s2, {
      seq: 3,
      type: "session_patch",
      sessionId: "s_1",
      patch: { costUsd: 0.14, thinking: "high" },
    });
    expect(s3.sessions.s_1?.costUsd).toBe(0.14);
    expect(s3.sessions.s_1?.thinking).toBe("high");

    const s4 = applyEvent(s3, {
      seq: 4,
      type: "session_status",
      sessionId: "s_1",
      status: "error",
      error: "boom",
    });
    expect(s4.sessions.s_1?.error).toBe("boom");
    const s5 = applyEvent(s4, { seq: 5, type: "session_status", sessionId: "s_1", status: "idle" });
    expect(s5.sessions.s_1?.error).toBeUndefined();

    const missing = applyEvent(s5, {
      seq: 6,
      type: "session_status",
      sessionId: "nope",
      status: "idle",
    });
    expect(missing.lastSeq).toBe(6);
    const missingPatch = applyEvent(missing, {
      seq: 7,
      type: "session_patch",
      sessionId: "nope",
      patch: { title: "x" },
    });
    expect(missingPatch.sessions.nope).toBeUndefined();
  });

  test("items handle start, delta, update and end", () => {
    let state = initialState();
    state = applyEvent(state, { seq: 1, type: "session_upsert", session: baseSession() });
    state = applyEvent(state, { seq: 2, type: "item_start", item: baseItem() });
    expect(state.itemsBySession.s_1?.length).toBe(1);

    state = applyEvent(state, {
      seq: 3,
      type: "item_delta",
      sessionId: "s_1",
      itemId: "i_1",
      channel: "text",
      delta: "Hello",
    });
    state = applyEvent(state, {
      seq: 4,
      type: "item_delta",
      sessionId: "s_1",
      itemId: "i_1",
      channel: "text",
      delta: " world",
    });
    expect(state.itemsBySession.s_1?.[0]?.text).toBe("Hello world");

    state = applyEvent(state, {
      seq: 5,
      type: "item_update",
      sessionId: "s_1",
      itemId: "i_1",
      patch: { status: "done", durationMs: 42 },
    });
    expect(state.itemsBySession.s_1?.[0]?.status).toBe("done");

    state = applyEvent(state, {
      seq: 6,
      type: "item_end",
      sessionId: "s_1",
      itemId: "i_1",
      item: baseItem({ status: "done", text: "Authoritative" }),
    });
    expect(state.itemsBySession.s_1?.[0]?.text).toBe("Authoritative");

    // second item append path
    state = applyEvent(state, {
      seq: 7,
      type: "item_start",
      item: baseItem({ id: "i_2", seq: 7 }),
    });
    expect(state.itemsBySession.s_1?.length).toBe(2);

    // deltas/updates for unknown item or session are ignored but advance lastSeq
    state = applyEvent(state, {
      seq: 8,
      type: "item_delta",
      sessionId: "s_1",
      itemId: "missing",
      channel: "text",
      delta: "x",
    });
    state = applyEvent(state, {
      seq: 9,
      type: "item_update",
      sessionId: "s_1",
      itemId: "missing",
      patch: {},
    });
    state = applyEvent(state, {
      seq: 10,
      type: "item_delta",
      sessionId: "no-session",
      itemId: "i_1",
      channel: "text",
      delta: "x",
    });
    expect(state.lastSeq).toBe(10);
    expect(sessionItems(state, "s_1").length).toBe(2);
    expect(sessionItems(state, "unknown")).toEqual([]);
  });

  test("approvals attach to sessions, resolve, and remove on session removal", () => {
    let state = initialState();
    state = applyEvent(state, { seq: 1, type: "session_upsert", session: baseSession() });
    state = applyEvent(state, {
      seq: 2,
      type: "session_upsert",
      session: baseSession({ id: "s_2", status: "running" }),
    });
    state = applyEvent(state, { seq: 3, type: "approval_request", approval: baseApproval() });
    expect(state.sessions.s_1?.pendingApprovalId).toBe("a_1");
    expect(pendingApprovalForSession(state, "s_1")?.id).toBe("a_1");
    expect(pendingApprovalForSession(state, "s_2")).toBeNull();

    // approval for unknown session still stored
    state = applyEvent(state, {
      seq: 4,
      type: "approval_request",
      approval: baseApproval({ id: "a_2", sessionId: "ghost" }),
    });
    expect(state.approvals.a_2).toBeDefined();

    state = applyEvent(state, {
      seq: 5,
      type: "approval_resolved",
      approvalId: "a_1",
      sessionId: "s_1",
      resolution: { decision: "allow_once", by: "phone", at: 10 },
    });
    expect(state.approvals.a_1?.status).toBe("resolved");
    expect(state.sessions.s_1?.pendingApprovalId).toBeUndefined();
    expect(pendingApprovalForSession(state, "s_1")).toBeNull();

    // resolving unknown approval / other session is harmless
    state = applyEvent(state, {
      seq: 6,
      type: "approval_resolved",
      approvalId: "nope",
      sessionId: "s_2",
      resolution: { decision: "deny", by: "phone", at: 11 },
    });
    // approval_request round-trip where session has different pending id
    state = applyEvent(state, {
      seq: 7,
      type: "approval_request",
      approval: baseApproval({ id: "a_3", createdAt: 3 }),
    });
    state = applyEvent(state, {
      seq: 8,
      type: "approval_resolved",
      approvalId: "a_3",
      sessionId: "s_1",
      resolution: { decision: "deny", by: "phone", at: 12 },
    });
    expect(state.approvals.a_3?.status).toBe("resolved");

    // item for session then remove session cascades items & approvals
    state = applyEvent(state, { seq: 9, type: "item_start", item: baseItem() });
    state = applyEvent(state, {
      seq: 10,
      type: "approval_request",
      approval: baseApproval({ id: "a_4", sessionId: "s_1" }),
    });
    state = applyEvent(state, { seq: 11, type: "session_removed", sessionId: "s_1" });
    expect(state.sessions.s_1).toBeUndefined();
    expect(state.itemsBySession.s_1).toBeUndefined();
    expect(state.approvals.a_4).toBeUndefined();
    expect(state.approvals.a_2).toBeDefined();
  });

  test("approval_resolved when session pending id differs keeps the pending link", () => {
    let state = initialState();
    state = applyEvent(state, { seq: 1, type: "session_upsert", session: baseSession() });
    state = applyEvent(state, {
      seq: 2,
      type: "approval_request",
      approval: baseApproval({ id: "a_1" }),
    });
    state = applyEvent(state, {
      seq: 3,
      type: "approval_resolved",
      approvalId: "ghost",
      sessionId: "s_1",
      resolution: { decision: "allow_once", by: "phone", at: 1 },
    });
    expect(state.sessions.s_1?.pendingApprovalId).toBe("a_1");
  });

  test("daemon status, heartbeat, unknown events and lastSeq monotonicity", () => {
    let state = initialState();
    state = applyEvent(state, { seq: 5, type: "heartbeat", at: 100 });
    expect(state.lastSeq).toBe(5);
    state = applyEvent(state, { seq: 2, type: "heartbeat", at: 101 });
    expect(state.lastSeq).toBe(5);

    state = applyEvent(state, {
      seq: 6,
      type: "daemon_status",
      connected: true,
      agents,
    });
    expect(state.connected).toBe(true);
    expect(state.agents?.claude.available).toBe(false);

    const unknown = { seq: 7, type: "future_event" } as unknown as DaemonEvent;
    expect(applyEvent(state, unknown)).toBe(state);
    expect(applyEvents(state, [])).toBe(state);
  });

  test("mock stream drives sessions, streaming text, diff card and approval resolution", () => {
    const events = buildMockEvents();
    for (let i = 1; i < events.length; i++) {
      expect(events[i]?.seq ?? 0).toBeGreaterThan(events[i - 1]?.seq ?? 0);
    }
    const state = applyEvents(initialState(), events);
    expect(state.connected).toBe(true);
    expect(Object.keys(state.sessions).length).toBe(3);

    const pi = state.sessions.s_pi_migrate;
    expect(pi?.status).toBe("idle");
    expect(pi?.costUsd).toBe(0.14);
    expect(pi?.pendingApprovalId).toBeUndefined();
    expect(state.approvals.a_migrate?.status).toBe("resolved");
    expect(state.approvals.a_migrate?.resolution?.decision).toBe("allow_once");

    const items = sessionItems(state, "s_pi_migrate");
    const text = items.find((i) => i.id === "i_text_1");
    expect(text?.text).toBe("I'll inspect the schema, add the migration and run the test suite.");
    const tool = items.find((i) => i.id === "i_tool_1");
    expect(tool?.status).toBe("done");
    expect(tool?.diff?.additions).toBe(42);
    expect(tool?.diff?.deletions).toBe(4);

    const claude = state.sessions.s_claude_auth;
    expect(claude?.status).toBe("running");
    expect(sessionItems(state, "s_claude_auth").length).toBe(2);
    expect(unreadCount(state)).toBe(1);
    expect(mockApproval.status).toBe("pending");
  });

  test("inbox sections ordering follows the daemon rules", () => {
    let state = initialState();
    const events: DaemonEvent[] = [
      {
        seq: 1,
        type: "session_upsert",
        session: baseSession({
          id: "s_old",
          status: "needs_you",
          updatedAt: 100,
          pendingApprovalId: "a_old",
        }),
      },
      {
        seq: 2,
        type: "session_upsert",
        session: baseSession({
          id: "s_new",
          status: "needs_you",
          updatedAt: 200,
          pendingApprovalId: "a_new",
        }),
      },
      {
        seq: 3,
        type: "approval_request",
        approval: baseApproval({ id: "a_old", sessionId: "s_old", createdAt: 50 }),
      },
      {
        seq: 4,
        type: "approval_request",
        approval: baseApproval({ id: "a_new", sessionId: "s_new", createdAt: 300 }),
      },
      {
        seq: 5,
        type: "session_upsert",
        session: baseSession({ id: "s_run1", status: "running", updatedAt: 10 }),
      },
      {
        seq: 6,
        type: "session_upsert",
        session: baseSession({ id: "s_run2", status: "running", updatedAt: 30 }),
      },
      {
        seq: 7,
        type: "session_upsert",
        session: baseSession({ id: "s_recent1", status: "idle", updatedAt: 5 }),
      },
      {
        seq: 8,
        type: "session_upsert",
        session: baseSession({ id: "s_recent2", status: "error", updatedAt: 25 }),
      },
    ];
    state = applyEvents(state, events);
    const sections = inboxSections(state);
    expect(sections.needsYou.map((s) => s.id)).toEqual(["s_old", "s_new"]);
    expect(sections.running.map((s) => s.id)).toEqual(["s_run2", "s_run1"]);
    expect(sections.recent.map((s) => s.id)).toEqual(["s_recent2", "s_recent1"]);
    // fallback when approval record is missing uses session.updatedAt
    const noApproval = applyEvents(initialState(), [
      {
        seq: 1,
        type: "session_upsert",
        session: baseSession({
          id: "s_x",
          status: "needs_you",
          updatedAt: 999,
          pendingApprovalId: "missing",
        }),
      },
    ]);
    expect(inboxSections(noApproval).needsYou[0]?.id).toBe("s_x");
  });
});
