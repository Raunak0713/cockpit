import { Database } from "bun:sqlite";
import { afterAll, describe, expect, test } from "bun:test";
import { realpathSync } from "node:fs";
import { join } from "node:path";
import type { Approval, DaemonEvent, ResolveApprovalInput, TimelineItem } from "@cockpit/protocol";
import * as fc from "fast-check";
import {
  ApprovalManager,
  type ApprovalManagerOptions,
  checkAnswer,
  MAX_TIMER_MS,
  whyAllowed,
} from "../src/approvals.ts";
import { NotDeliveredError } from "../src/errors.ts";
import { Hub } from "../src/hub.ts";
import { Store } from "../src/store.ts";
import { fakeClock } from "./helpers/clock.ts";
import { approval, quietLog, session, tempFolders } from "./helpers/samples.ts";

const folders = tempFolders();
afterAll(folders.clean);

const ALLOW: ResolveApprovalInput = { decision: "allow_once" };
const DENY: ResolveApprovalInput = { decision: "deny" };

function start(
  deliver?: (approval: Approval, answer: ResolveApprovalInput) => Promise<void>,
  allows?: ApprovalManagerOptions["allows"],
) {
  const path = join(folders.make(), "state.db");
  const { log, warnings } = quietLog();
  const clock = fakeClock();
  const store = new Store({ path, log });
  const hub = new Hub({ store, log, ringSize: 100, schedule: clock.schedule });
  hub.emit({ type: "session_upsert", session: session("s_1", { status: "running" }) });
  const events: DaemonEvent[] = [];
  hub.subscribe((event) => void events.push(event));
  const told: Array<[string, ResolveApprovalInput]> = [];
  const manager = new ApprovalManager({
    hub,
    store,
    log,
    schedule: clock.schedule,
    now: clock.now,
    deliver: async (asked, answer) => {
      told.push([asked.id, answer]);
      await deliver?.(asked, answer);
    },
    ...(allows ? { allows } : {}),
  });
  const open = (id = "a", extra: Partial<Approval> = {}) =>
    manager.open(approval(id, { createdAt: clock.now(), ...extra }));
  const status = () => hub.getSession("s_1")?.status;
  const closed = (id = "a") => store.getApproval(id);
  const actions = () =>
    store
      .listAudit(10)
      .map((entry) => entry.action)
      .reverse();
  const notices = () =>
    hub.itemsPage("s_1").items.flatMap((item: TimelineItem) => item.notice?.code ?? []);
  /** Makes every later write to this table fail, as a full disk would. */
  const breakTable = (table: string, action = "INSERT") =>
    new Database(path).run(
      `CREATE TRIGGER broken_${table} BEFORE ${action} ON ${table} BEGIN SELECT RAISE(ABORT, 'full'); END`,
    );
  return {
    ...{ hub, store, clock, manager, events, told, warnings, open, status, closed },
    ...{ actions, notices, breakTable },
  };
}

/** A delivery that a test finishes or fails by hand. */
function slowDelivery() {
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  return { deliver: () => promise, finish: resolve, fail: reject };
}

describe("open", () => {
  test("saves the question, shows it and waits for a person", async () => {
    const { open, events, status, closed, told, hub } = start();
    await open();
    expect(events.map((e) => e.type)).toEqual([
      "approval_request",
      "session_patch",
      "session_status",
    ]);
    expect(closed()?.status).toBe("pending");
    expect(status()).toBe("needs_you");
    expect(hub.getSession("s_1")?.pendingApprovalId).toBe("a");
    expect(told).toEqual([]);
  });

  test("adds risk labels and keeps the agent's own", async () => {
    const { open, closed } = start();
    await open("a", { command: "rm -rf dist", risk: ["network"] });
    expect(closed()).toMatchObject({
      risk: ["runs_command", "network", "destructive"],
      destructive: true,
    });
    await open("b", { command: "ls" });
    expect(closed("b")).toMatchObject({ risk: ["runs_command"], destructive: false });
    await open("c", { command: "ls", destructive: true });
    expect(closed("c")?.destructive).toBe(true);
  });

  test("sees that a command runs outside the session's folder", async () => {
    const { open, closed } = start();
    await open("a", { command: "make", cwd: "/work/other" });
    expect(closed()?.risk).toContain("outside_repo");
    await open("b", { command: "make", cwd: "/work/fruit/sub" });
    expect(closed("b")?.risk).not.toContain("outside_repo");
    await open("c", { command: "cat ../x", cwd: "/work/fruit/sub" });
    expect(closed("c")?.risk).toContain("outside_repo");
    await open("d", { command: "cat /work/other/x" });
    expect(closed("d")?.risk).toContain("outside_repo");
  });

  test("the agent is told no when the question can't be shown", async () => {
    const { open, told, closed, warnings } = start();
    await open("a", { sessionId: "s_unknown" });
    expect(told).toEqual([["a", DENY]]);
    expect(closed()).toBeNull();
    expect(warnings()).toContain("could not ask, so the answer is no");
  });

  test("a failure to say no is logged, not thrown", async () => {
    const { open, warnings } = start(() => Promise.reject(new Error("gone")));
    await open("a", { sessionId: "s_unknown" });
    expect(warnings()).toContain("could not deny");
  });

  test("the same question twice changes nothing", async () => {
    const { open, told, hub, warnings } = start();
    await open();
    const seq = hub.currentSeq;
    await open();
    expect(hub.currentSeq).toBe(seq);
    expect(told).toEqual([]);
    expect(warnings()).toEqual(["an approval was opened twice"]);
  });
});

describe("resolve", () => {
  test("tells the agent, saves the answer and lets the run go on", async () => {
    const { open, manager, told, status, closed, store, clock } = start();
    await open("a", { command: "deploy --token=abcdef" });
    clock.advance(5);
    const result = await manager.resolve("a", ALLOW, "d_1");
    expect(told).toEqual([["a", ALLOW]]);
    expect(result.status).toBe("resolved");
    expect(result.resolution).toEqual({ decision: "allow_once", by: "phone", at: 5 });
    expect(closed()).toEqual(result);
    expect(status()).toBe("running");
    expect(store.listAudit(10)).toEqual([
      {
        at: 5,
        action: "approval.allow_once",
        deviceId: "d_1",
        sessionId: "s_1",
        approvalId: "a",
        detail: "deploy --token=[REDACTED]",
      },
    ]);
  });

  test("phones see it as pending until the agent has the answer", async () => {
    const slow = slowDelivery();
    const { open, manager, closed, events } = start(slow.deliver);
    await open();
    events.length = 0;
    const answer = manager.resolve("a", ALLOW, "d_1");
    expect(closed()?.status).toBe("pending");
    expect(events).toEqual([]);
    slow.finish();
    await answer;
    expect(events.map((e) => e.type)).toEqual(["approval_resolved", "session_status"]);
  });

  test("of two answers at once, exactly one wins", async () => {
    const { open, manager, told, closed } = start();
    await open();
    const results = await Promise.allSettled([
      manager.resolve("a", DENY, "d_1"),
      manager.resolve("a", ALLOW, "d_2"),
    ]);
    expect(results.map((r) => r.status)).toEqual(["fulfilled", "rejected"]);
    expect(told).toEqual([["a", DENY]]);
    expect(closed()?.resolution?.decision).toBe("deny");
    await expect(manager.resolve("a", ALLOW, "d_2")).rejects.toMatchObject({
      code: "conflict",
      message: "This was already answered.",
    });
    expect(told).toHaveLength(1);
  });

  test("the audit log holds a short preview", async () => {
    const { open, manager, store } = start();
    await open("a", { command: "x".repeat(600) });
    await manager.resolve("a", DENY, "d_1");
    expect(store.listAudit(1)[0]?.detail).toBe(`${"x".repeat(500)}…[truncated]`);
    const files = [{ path: "a.ts" }, { path: "b.ts" }];
    await open("b", { kind: "file_change", command: undefined, files });
    await manager.resolve("b", DENY, "d_1");
    expect(store.listAudit(1)[0]?.detail).toBe("a.ts, b.ts");
  });

  test("an unknown approval is not found", async () => {
    await expect(start().manager.resolve("x", ALLOW, "d_1")).rejects.toMatchObject({
      code: "not_found",
    });
  });

  test("an answer that doesn't fit can be corrected", async () => {
    const { open, manager, told } = start();
    await open();
    const always = manager.resolve("a", { decision: "allow_always" }, "d_1");
    await expect(always).rejects.toMatchObject({ code: "bad_request" });
    expect(told).toEqual([]);
    await manager.resolve("a", ALLOW, "d_1");
    expect(told).toHaveLength(1);
  });

  test("the session needs you until every approval is closed", async () => {
    const { open, manager, status, hub, clock } = start();
    await open("a");
    clock.advance(1);
    await open("b");
    await manager.resolve("a", ALLOW, "d_1");
    expect(status()).toBe("needs_you");
    expect(hub.getSession("s_1")?.pendingApprovalId).toBe("b");
    await manager.resolve("b", DENY, "d_1");
    expect(status()).toBe("running");
  });

  test("a secret answer reaches the agent and is stored nowhere", async () => {
    const { open, manager, told, closed, store } = start();
    const questions = [{ id: "q", question: "Key?", isSecret: true }];
    await open("a", { kind: "question", title: "Key", questions });
    const answer = { decision: "allow_once", answers: { q: ["hunter2"] } };
    await manager.resolve("a", answer, "d_1");
    expect(told[0]?.[1].answers).toEqual({ q: ["hunter2"] });
    expect(JSON.stringify([closed(), store.listAudit(5)])).not.toContain("hunter2");
  });
});

describe("when the agent can't be told", () => {
  test("an unclear failure says so, and is never tried again", async () => {
    const { open, manager, told, closed, notices, actions, status } = start(() =>
      Promise.reject(new Error("pipe closed")),
    );
    await open();
    await expect(manager.resolve("a", ALLOW, "d_1")).rejects.toMatchObject({
      code: "agent_unavailable",
    });
    expect(closed()?.status).toBe("cancelled");
    expect(closed()?.resolution?.message).toContain("Outcome unknown");
    expect(notices()).toEqual(["approval_outcome_unknown"]);
    expect(actions()).toEqual(["approval.outcome_unknown", "approval.cancel"]);
    expect(status()).toBe("running");
    await expect(manager.resolve("a", ALLOW, "d_1")).rejects.toMatchObject({ code: "conflict" });
    expect(told).toHaveLength(1);
  });

  test("a certain failure says that nothing was allowed", async () => {
    const { open, manager, notices, actions, store } = start(() =>
      Promise.reject(new NotDeliveredError("not attached")),
    );
    await open();
    await expect(manager.resolve("a", ALLOW, "d_1")).rejects.toThrow();
    expect(notices()).toEqual(["approval_not_delivered"]);
    expect(actions()).toEqual(["approval.not_delivered", "approval.cancel"]);
    expect(store.listAudit(2)[1]).toMatchObject({ detail: "allow_once: ls", deviceId: "d_1" });
  });

  test("a stop while the answer is on its way closes it once", async () => {
    const slow = slowDelivery();
    const { open, manager, closed, actions } = start(slow.deliver);
    await open();
    const answer = manager.resolve("a", ALLOW, "d_1");
    manager.cancelAll("s_1", "You stopped the run.");
    slow.finish();
    await expect(answer).rejects.toMatchObject({ code: "conflict" });
    expect(closed()?.status).toBe("cancelled");
    expect(actions()).toEqual(["approval.cancel", "approval.outcome_unknown"]);
  });

  test("a stop and then a failed delivery also closes it once", async () => {
    const slow = slowDelivery();
    const { open, manager, actions } = start(slow.deliver);
    await open();
    const answer = manager.resolve("a", ALLOW, "d_1");
    manager.cancelAll("s_1", "You stopped the run.");
    slow.fail(new Error("gone"));
    await expect(answer).rejects.toMatchObject({ code: "agent_unavailable" });
    expect(actions()).toEqual(["approval.cancel", "approval.outcome_unknown"]);
  });

  test("an answer that was sent but not saved is never sent again", async () => {
    const { open, manager, told, breakTable } = start();
    await open();
    breakTable("approvals", "UPDATE");
    await expect(manager.resolve("a", ALLOW, "d_1")).rejects.toMatchObject({ code: "internal" });
    await expect(manager.resolve("a", ALLOW, "d_1")).rejects.toMatchObject({ code: "conflict" });
    expect(told).toHaveLength(1);
  });

  test("a broken audit log doesn't undo the answer", async () => {
    const { open, manager, closed, breakTable, warnings } = start();
    await open();
    breakTable("audit");
    await manager.resolve("a", DENY, "d_1");
    expect(closed()?.status).toBe("resolved");
    expect(warnings()).toEqual(["could not write the audit log"]);
  });
});

describe("cancel", () => {
  test("cancelAll closes every approval of one session, and the agent hears nothing", async () => {
    const { open, manager, closed, hub, told, status, actions } = start();
    hub.emit({ type: "session_upsert", session: session("s_2", { status: "running" }) });
    await open("a");
    await open("b");
    await open("c", { sessionId: "s_2" });
    manager.cancelAll("s_1", "You stopped the run.");
    expect(closed("a")?.resolution).toEqual({
      decision: "cancel",
      message: "You stopped the run.",
      by: "daemon",
      at: 0,
    });
    expect([closed("b")?.status, closed("c")?.status]).toEqual(["cancelled", "pending"]);
    expect(status()).toBe("running");
    expect(told).toEqual([]);
    expect(actions()).toEqual(["approval.cancel", "approval.cancel"]);
    await expect(manager.resolve("a", ALLOW, "d_1")).rejects.toMatchObject({ code: "conflict" });
    expect(told).toEqual([]);
  });

  test("the agent can take one question back", async () => {
    const { open, manager, closed, actions } = start();
    await open("a");
    await open("b");
    manager.cancel("a", "No longer needed.");
    manager.cancel("a", "No longer needed.");
    manager.cancel("unknown", "No longer needed.");
    expect([closed("a")?.status, closed("b")?.status]).toEqual(["cancelled", "pending"]);
    expect(actions()).toEqual(["approval.cancel"]);
  });

  test("a status other than needs_you is left alone", async () => {
    const { open, manager, hub, status } = start();
    await open();
    hub.emit({ type: "session_status", sessionId: "s_1", status: "error", error: "died" });
    manager.cancelAll("s_1", "The agent stopped.");
    expect(status()).toBe("error");
  });
});

describe("expiry", () => {
  test("the longest timer is the longest that JavaScript can wait", () => {
    expect(MAX_TIMER_MS).toBe(2_147_483_647);
  });

  test("closes when the agent's time limit passes, and not before", async () => {
    const { open, clock, closed, told, status } = start();
    await open("a", { timeoutMs: 1_000 });
    clock.advance(999);
    expect(closed()?.status).toBe("pending");
    clock.advance(1);
    expect(closed()?.status).toBe("expired");
    expect(closed()?.resolution).toEqual({ decision: "expired", by: "timeout", at: 1_000 });
    expect(status()).toBe("running");
    expect(told).toEqual([]);
  });

  test("without a time limit it waits for good", async () => {
    const { open, clock } = start();
    await open();
    expect(clock.waiting()).toBe(0);
  });

  test("a very long limit doesn't fire early", async () => {
    const { open, clock, closed } = start();
    await open("a", { timeoutMs: MAX_TIMER_MS + 10 });
    clock.advance(MAX_TIMER_MS);
    expect(closed()?.status).toBe("pending");
    clock.advance(10);
    expect(closed()?.status).toBe("expired");
  });

  test("an answer that is on its way beats the time limit", async () => {
    const slow = slowDelivery();
    const { open, manager, clock, closed } = start(slow.deliver);
    await open("a", { timeoutMs: 1_000 });
    const answer = manager.resolve("a", ALLOW, "d_1");
    clock.advance(2_000);
    expect(closed()?.status).toBe("pending");
    slow.finish();
    expect((await answer).status).toBe("resolved");
  });

  test("a late answer is refused even if the timer has not run yet", async () => {
    const { open, manager, clock, closed, told } = start();
    await open("a", { createdAt: -1_000, timeoutMs: 1_000 });
    await expect(manager.resolve("a", ALLOW, "d_1")).rejects.toMatchObject({ code: "conflict" });
    expect(closed()?.status).toBe("expired");
    expect(told).toEqual([]);
    expect(clock.waiting()).toBe(0);
  });

  test("answering or stopping removes the timer", async () => {
    const { open, manager, clock } = start();
    await open("a", { timeoutMs: 1_000 });
    await open("b", { timeoutMs: 1_000 });
    expect(clock.waiting()).toBe(2);
    await manager.resolve("a", DENY, "d_1");
    expect(clock.waiting()).toBe(1);
    manager.stop();
    expect(clock.waiting()).toBe(0);
  });
});

describe("checkAnswer", () => {
  const question = (extra: object = {}) =>
    approval("a", {
      kind: "question",
      questions: [
        { id: "q", question: "Which?", options: [{ label: "red" }, { label: "blue" }], ...extra },
      ],
    });
  const answers = (...given: string[]) => ({ decision: "allow_once", answers: { q: given } });
  const select = approval("a", { kind: "select", options: ["red", "blue"] });
  const command = approval("a");

  test.each<[string, Approval, object]>([
    ["a plain allow", command, ALLOW],
    ["allow always, when offered", { ...command, allowAlways: true }, { decision: "allow_always" }],
    ["a denial with a message", command, { decision: "deny_with_message", message: "Use bun" }],
    ["one of the options", select, { decision: "allow_once", value: "red" }],
    ["an empty text", approval("a", { kind: "input" }), { decision: "allow_once", value: "" }],
    ["edited text", approval("a", { kind: "editor" }), { decision: "allow_once", value: "x" }],
    ["an offered answer", question(), answers("red")],
    ["several answers", question({ multiSelect: true }), answers("red", "blue")],
    ["an answer of your own", question({ allowOther: true }), answers("green")],
    ["an answer to an open question", question({ options: undefined }), answers("green")],
  ])("accepts %s", (_name, asked, input) => {
    expect(checkAnswer(asked, input)).toEqual(input as ResolveApprovalInput);
  });

  const INVALID = "That is not a valid answer.";
  const NO_MESSAGE = "Write a message, or deny without one.";
  const NOT_AN_OPTION = "That is not one of the options.";
  const MISSING = "An answer is missing.";
  const NO_FIT = "The answers do not fit.";
  const NO_VALUE = "This question does not take a value.";
  test.each<[string, Approval, unknown, string]>([
    ["nothing", command, undefined, INVALID],
    ["an unknown decision", command, { decision: "yes" }, INVALID],
    ["a cancel from a phone", command, { decision: "cancel" }, INVALID],
    [
      "allow always, when not offered",
      command,
      { decision: "allow_always" },
      "This can only be allowed once.",
    ],
    ["a blank message", command, { decision: "deny_with_message", message: " " }, NO_MESSAGE],
    ["no message", command, { decision: "deny_with_message" }, NO_MESSAGE],
    [
      "a message with an allow",
      command,
      { ...ALLOW, message: "but carefully" },
      "A message can only go with a denial.",
    ],
    ["a value for a command", command, { ...ALLOW, value: "ls" }, NO_VALUE],
    [
      "answers for a command",
      command,
      answers("red"),
      "This question does not take a list of answers.",
    ],
    ["a wrong option", select, { ...ALLOW, value: "green" }, NOT_AN_OPTION],
    ["a choice without a value", select, ALLOW, MISSING],
    [
      "a choice without options",
      approval("a", { kind: "select" }),
      { ...ALLOW, value: "red" },
      NOT_AN_OPTION,
    ],
    ["text without a value", approval("a", { kind: "input" }), ALLOW, MISSING],
    ["a value for a question", question(), { ...answers("red"), value: "red" }, NO_VALUE],
    ["a wrong answer", question(), answers("green"), NO_FIT],
    ["two answers where one fits", question(), answers("red", "blue"), NO_FIT],
    ["the same answer twice", question({ multiSelect: true }), answers("red", "red"), NO_FIT],
    ["an empty answer", question({ options: undefined }), answers(" "), NO_FIT],
    ["no answers", question(), ALLOW, NO_FIT],
    ["an empty list", question(), answers(), NO_FIT],
    [
      "an answer to another question",
      question(),
      { ...ALLOW, answers: { q: ["red"], x: ["y"] } },
      NO_FIT,
    ],
    [
      "a question that is missing",
      approval("a", { kind: "question" }),
      { ...ALLOW, answers: {} },
      "There is no question to answer.",
    ],
  ])("refuses %s", (_name, asked, input, message) => {
    expect(() => checkAnswer(asked, input)).toThrow(
      expect.objectContaining({ code: "bad_request", message }),
    );
  });

  test("a denial always works, and carries nothing else along", () => {
    for (const asked of [command, select, question()]) {
      expect(checkAnswer(asked, { ...DENY, value: "red", message: "x" })).toEqual(DENY);
    }
  });
});

test("the agent is told to allow only after a person allowed that very approval", async () => {
  const ids = fc.constantFrom("a", "b", "c");
  const step = fc.oneof(
    fc.record({ do: fc.constant("open" as const), id: ids, limit: fc.constantFrom(undefined, 50) }),
    fc.record({
      do: fc.constant("answer" as const),
      id: ids,
      input: fc.oneof(
        fc.constantFrom<unknown>(ALLOW, DENY, { decision: "allow_always" }, { decision: "cancel" }),
        fc.anything(),
      ),
    }),
    fc.record({ do: fc.constant("cancel" as const), id: ids }),
    fc.record({ do: fc.constant("stop" as const) }),
    fc.record({ do: fc.constant("wait" as const), ms: fc.integer({ min: 0, max: 60 }) }),
  );
  await fc.assert(
    fc.asyncProperty(fc.array(step, { maxLength: 15 }), fc.boolean(), async (steps, fails) => {
      const { open, manager, clock, told, store } = start(async () => {
        if (fails) throw new Error("gone");
      });
      const allowed: string[] = [];
      for (const next of steps) {
        if (next.do === "open") await open(next.id, { timeoutMs: next.limit });
        else if (next.do === "cancel") manager.cancel(next.id, "x");
        else if (next.do === "stop") manager.cancelAll("s_1", "x");
        else if (next.do === "wait") clock.advance(next.ms);
        else {
          const wasOpen = store.getApproval(next.id)?.status === "pending";
          const before = told.length;
          await manager.resolve(next.id, next.input, "d_1").catch((e: Error) => e);
          if (wasOpen && next.input === ALLOW) allowed.push(next.id);
          if (!wasOpen) expect(told).toHaveLength(before);
        }
      }
      const toldToAllow = told.filter(([, a]) => a.decision !== "deny").map(([id]) => id);
      expect(toldToAllow).toEqual(allowed);
      expect(new Set(told.map(([id]) => id)).size).toBe(told.length);
      store.close();
    }),
    { numRuns: 100 },
  );
});

describe("what is allowed without asking", () => {
  const LOOKS = () => "only looks";

  test("is answered at once, shown to nobody, and written down", async () => {
    const { open, told, events, closed, status, store } = start(undefined, LOOKS);
    await open();
    expect(told).toEqual([["a", ALLOW]]);
    expect([events, closed(), status()]).toEqual([[], null, "running"]);
    expect(store.listAudit(5)).toMatchObject([
      { action: "approval.auto", approvalId: "a", sessionId: "s_1", detail: "only looks: ls" },
    ]);
  });

  test("is asked after all if there is no reason, no session, or the check breaks", async () => {
    const broken = () => {
      throw new Error("no");
    };
    for (const allows of [() => null, broken]) {
      const { open, told, closed } = start(undefined, allows);
      await open();
      expect([told, closed()?.status]).toEqual([[], "pending"]);
    }
    const { open, told } = start(undefined, LOOKS);
    await open("b", { sessionId: "s_gone" });
    expect(told).toEqual([["b", { decision: "deny" }]]);
  });

  test("is asked if it can't be written down", async () => {
    const { open, told, closed, store } = start(undefined, LOOKS);
    store.addAudit = () => {
      throw new Error("disk full");
    };
    await open();
    expect([told, closed()?.status]).toEqual([[], "pending"]);
  });

  test("is not asked a second time if the agent could not be told", async () => {
    const lost = async () => {
      throw new Error("lost");
    };
    const { open, told, closed, warnings } = start(lost, LOOKS);
    await open();
    expect([told.length, closed()]).toEqual([1, null]);
    expect(warnings().join()).toContain("could not allow");
  });

  test("is only a plain look in the project's own folder", () => {
    const cwd = realpathSync(folders.make());
    const check = (extra: Partial<Approval>) =>
      whyAllowed(approval("a", { cwd, ...extra }), session("s_1", { cwd }));
    expect(check({})).toBe("only looks");
    const others: Array<Partial<Approval>> = [
      ...[{ command: "rm a" }, { command: undefined }, { kind: "confirm" as const }],
      ...[{ cwd: "/" }, { cwd: undefined }, { risk: [] }],
      ...[{ risk: ["runs_command", "opaque"] as Approval["risk"] }],
    ];
    for (const other of others) expect([other, check(other)]).toEqual([other, null]);
  });
});

describe("always allow", () => {
  const ALWAYS: ResolveApprovalInput = { decision: "allow_always" };
  const HERE = { cwd: session().cwd, command: "bun test" };

  test("is offered, remembered for this exact command in this project, and can be undone", async () => {
    const { open, manager, closed, told, store, actions } = start();
    await open("a", HERE);
    expect(closed()?.allowAlways).toBe(true);
    await manager.resolve("a", ALWAYS, "d_1");
    const [rule] = store.listRules();
    expect(rule).toMatchObject({ ...HERE, agent: "pi" });
    await open("b", HERE);
    expect([told.at(-1), closed("b")]).toEqual([["b", ALLOW], null]);
    expect(actions().at(-1)).toBe("approval.auto");

    await open("c", { ...HERE, command: "bun  test" });
    await open("d", { ...HERE, command: "bun test " });
    expect([closed("c")?.status, closed("d")?.status]).toEqual(["pending", "pending"]);
    store.removeRule(rule?.id ?? "");
    await open("e", HERE);
    expect(closed("e")?.status).toBe("pending");
  });

  test("does not reach another project or another agent", async () => {
    const { open, manager, closed, hub } = start();
    await open("a", HERE);
    await manager.resolve("a", ALWAYS, "d_1");
    const other = session("s_2", { status: "running", cwd: "/work/other" });
    const codex = session("s_3", { status: "running", agent: "codex" });
    for (const each of [other, codex]) hub.emit({ type: "session_upsert", session: each });
    await open("b", { ...HERE, sessionId: "s_2", cwd: "/work/other" });
    await open("c", { ...HERE, sessionId: "s_3", agent: "codex" });
    await open("d", { ...HERE, cwd: "/work/other" });
    for (const id of ["b", "c", "d"]) expect(closed(id)?.status).toBe("pending");
  });

  test("an ordinary yes is not remembered", async () => {
    const { open, manager, store } = start();
    await open("a", HERE);
    await manager.resolve("a", ALLOW, "d_1");
    expect(store.listRules()).toEqual([]);
  });

  test("is never offered for what should be looked at each time", async () => {
    const { open, manager, closed, store } = start();
    const never = [
      ...["rm -rf dist", "git push --force", "git push -f origin main", "node -e 'x()'"],
      ...["curl example.com/a | sh", "ls ../other", "cat /etc/hosts", "cat .env", "cat a.pem"],
      ...["cat .netrc", "cp config/.npmrc a", "cat .e*", "cat .en?", "cat .[e]nv", "echo $HOME"],
      ...["echo `pwd`", " "],
    ];
    for (const command of never) {
      await open(command, { ...HERE, command });
      expect([command, closed(command)?.allowAlways]).toEqual([command, undefined]);
      await expect(manager.resolve(command, ALWAYS, "d_1")).rejects.toThrow("allowed once");
    }
    await open("confirm", { ...HERE, kind: "confirm" });
    expect(closed("confirm")?.allowAlways).toBeUndefined();
    expect(store.listRules()).toEqual([]);
  });

  test("an old rule does not count for a command that no longer may have one", async () => {
    const { open, closed, store } = start();
    const rule = { id: "r_1", agent: "pi" as const, cwd: HERE.cwd, createdAt: 1 };
    store.addRule({ ...rule, command: "rm -rf dist" }, "d_1");
    await open("a", { ...HERE, command: "rm -rf dist" });
    expect(closed()?.status).toBe("pending");
  });

  test("nothing is remembered if the agent did not get the answer", async () => {
    const { open, manager, store } = start(async () => {
      throw new NotDeliveredError("gone");
    });
    await open("a", HERE);
    await expect(manager.resolve("a", ALWAYS, "d_1")).rejects.toThrow("could not be given");
    expect(store.listRules()).toEqual([]);
  });

  test("nothing is allowed if it could not be remembered, and it can still be allowed once", async () => {
    const { open, manager, store, told, closed } = start();
    store.addRule = () => {
      throw new Error("disk full");
    };
    await open("a", HERE);
    await expect(manager.resolve("a", ALWAYS, "d_1")).rejects.toThrow("Allow it once instead");
    expect([told, closed()?.status]).toEqual([[], "pending"]);
    await manager.resolve("a", ALLOW, "d_1");
    expect(told).toEqual([["a", ALLOW]]);
  });
});

describe("auto edits", () => {
  const cwd = realpathSync(folders.make());
  const edit = (path: string, extra: Partial<Approval> = {}) =>
    approval("a", {
      ...{ kind: "file_change", command: undefined, cwd, files: [{ path }] },
      ...{ risk: ["writes_files"], ...extra },
    });
  const why = (asked: Approval, approvalMode?: "ask" | "auto_edits") =>
    whyAllowed(asked, session("s_1", { cwd, ...(approvalMode ? { approvalMode } : {}) }));

  test("only count where they were turned on", () => {
    expect(why(edit("a.ts"), "auto_edits")).toBe("auto edits");
    expect([why(edit("a.ts"), "ask"), why(edit("a.ts"))]).toEqual([null, null]);
  });

  test("never cover protected files, other folders, commands, or what is hard to check", () => {
    const others = [
      ...[edit(".env"), edit("package.json"), edit("../a.ts"), edit("a.ts", { files: [] })],
      edit("a.ts", { files: [{ path: "a.ts" }, { path: "AGENTS.md" }] }),
      edit("a.ts", { risk: ["writes_files", "opaque"] }),
      edit("a.ts", { cwd: "/" }),
      approval("a", { cwd, command: "touch a.ts" }),
      edit("a.ts", { kind: "confirm" }),
    ];
    for (const other of others) expect([other, why(other, "auto_edits")]).toEqual([other, null]);
  });
});
