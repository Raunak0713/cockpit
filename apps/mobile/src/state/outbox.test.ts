import { describe, expect, test } from "bun:test";
import { item } from "../../../../packages/daemon/test/helpers/samples.ts";
import { ApiError } from "../net/api.ts";
import {
  afterError,
  afterReply,
  change,
  type OutMessage,
  remove,
  withCleared,
  withoutShown,
} from "./outbox.ts";

const message = (id: string, extra: Partial<OutMessage> = {}): OutMessage => ({
  ...{ clientMsgId: id, sessionId: "s_1", text: id, disposition: "auto", state: "sent" },
  ...extra,
});

describe("outbox", () => {
  test("a change touches one message, and an old problem goes away", () => {
    const outbox = [message("a", { state: "failed", problem: "No." }), message("b")];
    const next = change(outbox, "a", { state: "sending" });
    expect(next).toEqual([message("a", { state: "sending" }), message("b")]);
    expect("problem" in (next[0] ?? {})).toBe(false);
    expect(remove(next, "a")).toEqual([message("b")]);
  });

  test("a message goes away once its own session shows it", () => {
    const outbox = [message("a"), message("b")];
    expect(withoutShown(outbox, {})).toBe(outbox);
    expect(withoutShown(outbox, { s_2: [item("i", 1, { clientMsgId: "a" })] })).toBe(outbox);
    expect(withoutShown(outbox, { s_1: [item("i", 1, { clientMsgId: "a" })] })).toEqual([
      message("b"),
    ]);
  });

  test("a stop gives back what was queued, each text once", () => {
    const outbox = [
      message("1", { text: "same", state: "sending" }),
      message("2", { text: "same" }),
      message("3", { text: "same", sessionId: "s_2" }),
      message("4", { text: "other", state: "waiting" }),
    ];
    const states = (cleared: string[]) =>
      withCleared(outbox, "s_1", cleared).map(({ state }) => state);
    expect(states(["same", "other"])).toEqual(["failed", "sent", "sent", "waiting"]);
    expect(states(["same", "same"])).toEqual(["failed", "failed", "sent", "waiting"]);
    expect(withCleared(outbox, "s_1", ["same"])[0]?.problem).toBe(
      "The run was stopped before this was read.",
    );
    expect(states([])).toEqual(["sending", "sent", "sent", "waiting"]);
  });

  test("only what surely didn't arrive may be sent again without asking", () => {
    expect(afterReply({ status: "sent" })).toEqual({ state: "sent" });
    expect(afterReply({ status: "maybe_sent" })).toEqual({
      ...{ state: "unsure", problem: "This may have arrived. Look before you send it again." },
    });
    const after = (code: ApiError["code"]) => afterError(new ApiError(code, "Why."));
    expect(after("unreachable")).toEqual({ state: "waiting" });
    expect(after("internal")).toEqual({ state: "unsure", problem: "Why." });
    expect(after("agent_unavailable")).toEqual({ state: "failed", problem: "Why." });
    expect(afterError(new Error("x"))).toEqual({
      ...{ state: "unsure", problem: "Something went wrong." },
    });
  });
});
