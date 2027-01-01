import { describe, expect, test } from "bun:test";
import type { Approval, ApprovalDecision, DaemonEvent, Session } from "@cockpit/protocol";
import { type AppState, applyEvents, initialState, pendingApprovalForSession } from "./reducer.ts";

const session: Session = {
  id: "s_1",
  agent: "pi",
  nativeId: "n_1",
  title: "Session",
  cwd: "/tmp/repo",
  status: "error",
  unread: false,
  createdAt: 1,
  updatedAt: 2,
  error: "It broke",
  lastLine: "Last words",
};

describe("session_patch", () => {
  const patched = (patch: Record<string, unknown>) =>
    applyEvents(initialState(), [
      { seq: 1, type: "session_upsert", session },
      { seq: 2, type: "session_patch", sessionId: "s_1", patch },
    ]).sessions.s_1;

  test("null removes the field and a missing key leaves it alone", () => {
    const next = patched({ error: null, status: "idle" });
    expect(next).toEqual({ ...session, status: "idle", error: undefined });
    expect(next && "error" in next).toBe(false);
    expect(next?.lastLine).toBe("Last words");
  });

  test("a patch cannot move a session to another id", () => {
    expect(patched({ id: "s_2", title: "New" })).toEqual({ ...session, title: "New" });
  });
});

describe("several approvals in one session", () => {
  const approval = (id: string, createdAt: number, sessionId = "s_1"): Approval => ({
    id,
    sessionId,
    agent: "pi",
    createdAt,
    kind: "command",
    title: `Run ${id}?`,
    risk: ["runs_command"],
    status: "pending",
  });
  const request = (seq: number, a: Approval): DaemonEvent => ({
    seq,
    type: "approval_request",
    approval: a,
  });
  const close = (
    seq: number,
    approvalId: string,
    decision: ApprovalDecision = "allow_once",
  ): DaemonEvent => ({
    seq,
    type: "approval_resolved",
    approvalId,
    sessionId: "s_1",
    resolution: { decision, by: "phone", at: seq },
  });
  const start = (...approvals: Approval[]): AppState =>
    applyEvents(initialState(), [
      { seq: 1, type: "session_upsert", session: { ...session, status: "needs_you" } },
      ...approvals.map((a, i) => request(i + 2, a)),
    ]);

  test("the session points at the oldest one, whatever order they arrive in", () => {
    const older = approval("a_old", 10);
    const newer = approval("a_new", 20);
    expect(start(older, newer).sessions.s_1?.pendingApprovalId).toBe("a_old");
    expect(start(newer, older).sessions.s_1?.pendingApprovalId).toBe("a_old");
  });

  test("closing them oldest first moves on to the next, then clears", () => {
    let state = start(approval("a_1", 10), approval("a_2", 20), approval("a_3", 30));
    state = applyEvents(state, [close(5, "a_1")]);
    expect(state.sessions.s_1?.pendingApprovalId).toBe("a_2");
    state = applyEvents(state, [close(6, "a_2"), close(7, "a_3")]);
    expect(state.sessions.s_1 && "pendingApprovalId" in state.sessions.s_1).toBe(false);
    expect(pendingApprovalForSession(state, "s_1")).toBeNull();
  });

  test("closing them newest first keeps pointing at the oldest", () => {
    let state = start(approval("a_1", 10), approval("a_2", 20));
    state = applyEvents(state, [close(4, "a_2")]);
    expect(state.sessions.s_1?.pendingApprovalId).toBe("a_1");
    state = applyEvents(state, [close(5, "a_1")]);
    expect(state.sessions.s_1?.pendingApprovalId).toBeUndefined();
  });

  test("an approval waiting in another session is never picked", () => {
    const state = applyEvents(start(approval("a_1", 10)), [
      request(3, approval("a_other", 5, "s_2")),
      close(4, "a_1"),
    ]);
    expect(state.sessions.s_1?.pendingApprovalId).toBeUndefined();
    expect(state.approvals.a_other?.status).toBe("pending");
  });

  test("the decision sets the final status and is kept", () => {
    const expected: Record<ApprovalDecision, Approval["status"]> = {
      allow_once: "resolved",
      allow_always: "resolved",
      deny: "resolved",
      deny_with_message: "resolved",
      cancel: "cancelled",
      expired: "expired",
    };
    for (const [decision, status] of Object.entries(expected)) {
      const state = applyEvents(start(approval("a_1", 10)), [
        close(3, "a_1", decision as ApprovalDecision),
      ]);
      expect(state.approvals.a_1?.status).toBe(status);
      expect(state.approvals.a_1?.resolution?.decision).toBe(decision as ApprovalDecision);
      expect(state.sessions.s_1?.pendingApprovalId).toBeUndefined();
    }
  });
});
