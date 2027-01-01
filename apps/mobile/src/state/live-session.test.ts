import { describe, expect, test } from "bun:test";
import { buildMockLiveSessionEvents } from "./mock.ts";
import {
  applyEvents,
  initialState,
  pendingApprovalForSession,
  sessionItems,
} from "./reducer.ts";

describe("mock live session stream", () => {
  test("produces a pending approval, streaming text and a diff card", () => {
    const events = buildMockLiveSessionEvents();
    expect(events.map((e) => e.seq)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    const state = applyEvents(initialState(), events);
    const session = state.sessions.s_pi_migrate;
    expect(session?.status).toBe("needs_you");
    expect(session?.pendingApprovalId).toBe("a_migrate");
    expect(pendingApprovalForSession(state, "s_pi_migrate")?.command).toBe("bun run migrate");

    const items = sessionItems(state, "s_pi_migrate");
    expect(items.map((i) => i.kind)).toEqual([
      "user_message",
      "thinking",
      "assistant_text",
      "tool_call",
    ]);
    expect(items[2]?.status).toBe("streaming");
    expect(items[3]?.diff?.additions).toBe(42);
    expect(items[3]?.diff?.files.length).toBe(2);
  });
});
