import { describe, expect, test } from "bun:test";
import type { Session } from "@cockpit/protocol";
import { applyEvents, initialState } from "./reducer.ts";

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
