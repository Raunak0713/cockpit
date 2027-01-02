import { afterAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import type { AgentKind, Approval, SessionStatus } from "@cockpit/protocol";
import { Hub } from "../src/hub.ts";
import {
  LONG_RUN_MS,
  type News,
  Notifier,
  type PushMessage,
  REMIND_MS,
  RETRY_MS,
  SPACE_MS,
  WAIT_MS,
} from "../src/notify.ts";
import { Store } from "../src/store.ts";
import { fakeClock } from "./helpers/clock.ts";
import { approval, quietLog, session, tempFolders } from "./helpers/samples.ts";

const folders = tempFolders();
const stores: Store[] = [];
afterAll(() => {
  for (const store of stores) store.close();
  folders.clean();
});

function start(wants: (news: News, agent: AgentKind) => boolean = () => true) {
  const clock = fakeClock();
  const { log, warnings } = quietLog();
  const store = new Store({ path: join(folders.make(), "state.db"), log });
  stores.push(store);
  const hub = new Hub({ store, log, ringSize: 100, schedule: clock.schedule });
  const sent: Array<PushMessage & { at: number }> = [];
  const failures: Error[] = [];
  const notifier = new Notifier({
    ...{ hub, log, wants, schedule: clock.schedule, now: clock.now },
    send: async (message) => {
      const failure = failures.shift();
      if (failure) throw failure;
      sent.push({ ...message, at: clock.now() });
    },
  });
  const add = (id: string, agent: AgentKind = "pi") =>
    hub.emit({ type: "session_upsert", session: session(id, { agent }) });
  add("s_1");
  const status = (next: SessionStatus, sessionId = "s_1") =>
    hub.emit({ type: "session_status", sessionId, status: next });
  const ask = (id: string, extra: Partial<Approval> = {}) => {
    hub.emit({ type: "approval_request", approval: approval(id, extra) });
    status("needs_you", extra.sessionId);
  };
  const answer = (approvalId: string, sessionId = "s_1") =>
    hub.emit({
      ...{ type: "approval_resolved", approvalId, sessionId },
      resolution: { decision: "allow_once", by: "phone", at: 1 },
    });
  const texts = () => sent.map(({ text }) => text);
  const times = () => sent.map(({ at }) => at);
  /** A run that is long enough to be announced. */
  const run = (end: SessionStatus = "idle", ms = LONG_RUN_MS + 1) => {
    status("running");
    clock.advance(ms);
    status(end);
  };
  return {
    ...{ clock, hub, warnings, notifier, sent, failures, add, status, ask, answer, run },
    ...{ texts, times },
  };
}

/** Lets a failed message be noticed. */
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

describe("what is said", () => {
  test.each([
    ["command", "pi needs your approval"],
    ["file_change", "pi needs your approval"],
    ["permissions", "pi needs your approval"],
    ["confirm", "pi has a question"],
    ["select", "pi has a question"],
    ["input", "pi has a question"],
    ["editor", "pi has a question"],
    ["question", "pi has a question"],
  ] as const)("a request of the kind %s: %s", (kind, text) => {
    const { ask, clock, sent } = start();
    ask("a_1", { kind });
    clock.advance(WAIT_MS);
    expect(sent).toEqual([{ text, isUrgent: true, path: "approval/a_1", at: WAIT_MS }]);
  });

  test("the end of a run, good or bad", () => {
    const good = start();
    good.run("idle");
    good.clock.advance(WAIT_MS);
    const path = "session/s_1";
    expect(good.sent).toMatchObject([{ text: "pi finished", isUrgent: false, path }]);
    const bad = start();
    bad.run("error", 1);
    bad.clock.advance(WAIT_MS);
    expect(bad.sent).toMatchObject([{ text: "pi ran into a problem", isUrgent: false, path }]);
  });

  test("the agent goes by its name", () => {
    const { add, ask, clock, texts } = start();
    add("s_2", "codex");
    add("s_3", "claude");
    ask("a_2", { sessionId: "s_2", agent: "codex" });
    ask("a_3", { sessionId: "s_3", agent: "claude" });
    clock.advance(WAIT_MS);
    expect(texts()).toEqual(["Codex needs your approval", "Claude needs your approval"]);
  });

  test("nothing about the work is ever in a message", () => {
    const { hub, ask, answer, run, clock, sent } = start();
    const secrets = {
      ...{ title: "PLANTED title", message: "PLANTED message", reason: "PLANTED reason" },
      ...{ command: "cat PLANTED", cwd: "/work/PLANTED" },
      files: [{ path: "src/PLANTED.ts", diff: "PLANTED" }],
      questions: [{ id: "q", question: "PLANTED?" }],
    };
    const patch = { title: "PLANTED", cwd: "/PLANTED", lastLine: "PLANTED", error: "PLANTED" };
    hub.emit({ type: "session_patch", sessionId: "s_1", patch });
    ask("a_1", { ...secrets });
    clock.advance(WAIT_MS);
    answer("a_1");
    ask("a_2", { ...secrets, kind: "question" });
    clock.advance(SPACE_MS);
    answer("a_2");
    run();
    clock.advance(SPACE_MS);
    run("error");
    clock.advance(SPACE_MS);
    expect(sent).toHaveLength(4);
    expect(JSON.stringify(sent)).not.toMatch(/PLANTED|\/work|src/);
  });
});

describe("what is left out", () => {
  test("a request that is answered at once", () => {
    const { ask, answer, clock, sent } = start();
    ask("a_1");
    clock.advance(WAIT_MS - 1);
    expect(sent).toEqual([]);
    answer("a_1");
    clock.advance(REMIND_MS);
    expect(sent).toEqual([]);
  });

  test("the end of a short run", () => {
    const { run, clock, sent } = start();
    run("idle", LONG_RUN_MS);
    clock.advance(SPACE_MS);
    expect(sent).toEqual([]);
  });

  test("an agent that is opened, and a run that is closed", () => {
    const { status, run, clock, sent } = start();
    status("connecting");
    clock.advance(LONG_RUN_MS * 2);
    status("idle");
    clock.advance(WAIT_MS);
    run("closed");
    clock.advance(WAIT_MS);
    // The run that was closed is over, so its time does not count for this.
    status("idle");
    clock.advance(WAIT_MS);
    expect(sent).toEqual([]);
  });

  test("an end that is followed by more work", () => {
    const { run, status, clock, sent } = start();
    run();
    status("running");
    clock.advance(WAIT_MS);
    expect(sent).toEqual([]);
  });

  test("a session that was deleted", () => {
    const { hub, ask, run, clock, sent } = start();
    run();
    ask("a_1");
    hub.emit({ type: "session_removed", sessionId: "s_1" });
    clock.advance(REMIND_MS);
    expect(sent).toEqual([]);
  });

  test("everything while the app is open", () => {
    const { hub, ask, run, clock, texts, times } = start();
    hub.setInFront("phone", true);
    run();
    clock.advance(WAIT_MS);
    ask("a_1");
    const askedAt = clock.now();
    clock.advance(WAIT_MS);
    hub.setInFront("phone", false);
    clock.advance(REMIND_MS);
    // It is still open after five minutes, and now nobody is looking.
    expect(texts()).toEqual(["pi needs your approval"]);
    expect(times()).toEqual([askedAt + REMIND_MS]);
  });

  test("what the person does not want to hear", () => {
    const asked: string[] = [];
    const { ask, answer, run, clock, texts } = start((news, agent) => {
      asked.push(`${agent} ${news}`);
      return news !== "finished";
    });
    ask("a_1");
    clock.advance(WAIT_MS);
    answer("a_1");
    run();
    clock.advance(WAIT_MS);
    expect(asked).toEqual(["pi approval", "pi finished"]);
    expect(texts()).toEqual(["pi needs your approval"]);
  });
});

describe("timing", () => {
  test("a request that stays open is announced twice, and no more", () => {
    const { ask, clock, times } = start();
    ask("a_1");
    clock.advance(REMIND_MS * 10);
    expect(times()).toEqual([WAIT_MS, REMIND_MS]);
  });

  test("a run counts from its start, also if it had to ask", () => {
    const { status, ask, answer, clock, texts } = start();
    status("running");
    clock.advance(LONG_RUN_MS - 1_000);
    ask("a_1");
    clock.advance(1_000);
    answer("a_1");
    status("running");
    clock.advance(1);
    status("idle");
    clock.advance(WAIT_MS);
    expect(texts()).toEqual(["pi finished"]);
  });

  test("messages about one session keep their distance, and none is lost", () => {
    const { ask, clock, sent } = start();
    ask("a_1");
    clock.advance(1_000);
    ask("a_2");
    clock.advance(WAIT_MS + SPACE_MS);
    expect(sent.map(({ path, at }) => [path, at])).toEqual([
      ["approval/a_1", WAIT_MS],
      ["approval/a_2", WAIT_MS + SPACE_MS],
    ]);
  });

  test("one that was answered while it waited for its turn is dropped", () => {
    const { ask, answer, clock, sent } = start();
    ask("a_1");
    ask("a_2");
    clock.advance(WAIT_MS);
    answer("a_2");
    clock.advance(SPACE_MS);
    expect(sent).toHaveLength(1);
  });

  test("another session does not have to wait", () => {
    const { add, ask, clock, times } = start();
    add("s_2");
    ask("a_1");
    ask("a_2", { sessionId: "s_2" });
    clock.advance(WAIT_MS);
    expect(times()).toEqual([WAIT_MS, WAIT_MS]);
  });
});

describe("when sending fails", () => {
  test("it is tried again, and then logged", async () => {
    const { ask, clock, failures, sent, warnings } = start();
    const [first = 0, second = 0] = RETRY_MS;
    failures.push(new Error("no"), new Error("no"), new Error("no"));
    ask("a_1");
    clock.advance(WAIT_MS);
    await settle();
    expect(failures).toHaveLength(2);
    clock.advance(first);
    await settle();
    expect(failures).toHaveLength(1);
    expect(warnings()).toEqual([]);
    clock.advance(second);
    await settle();
    expect(failures).toHaveLength(0);
    expect(warnings()).toEqual(["could not notify the phone"]);
    expect(sent).toEqual([]);
  });

  test("the next try works, unless it was answered meanwhile", async () => {
    const [first = 0] = RETRY_MS;
    const open = start();
    open.failures.push(new Error("no"));
    open.ask("a_1");
    open.clock.advance(WAIT_MS);
    await settle();
    open.clock.advance(first);
    expect(open.times()).toEqual([WAIT_MS + first]);
    const answered = start();
    answered.failures.push(new Error("no"));
    answered.ask("a_1");
    answered.clock.advance(WAIT_MS);
    await settle();
    answered.answer("a_1");
    answered.clock.advance(first);
    expect(answered.sent).toEqual([]);
  });

  test("a failed message keeps the distance to the one before it", async () => {
    const { ask, answer, clock, failures, times } = start();
    const [first = 0] = RETRY_MS;
    ask("a_1");
    clock.advance(WAIT_MS);
    answer("a_1");
    clock.advance(SPACE_MS);
    failures.push(new Error("no"));
    ask("a_2");
    clock.advance(WAIT_MS);
    await settle();
    clock.advance(first);
    expect(times()).toEqual([WAIT_MS, WAIT_MS + SPACE_MS + WAIT_MS + first]);
  });
});

test("after a stop nothing is sent or planned", async () => {
  const { notifier, ask, clock, failures, sent } = start();
  ask("a_1");
  failures.push(new Error("no"));
  clock.advance(WAIT_MS);
  notifier.stop();
  await settle();
  ask("a_2");
  clock.advance(REMIND_MS);
  expect(sent).toEqual([]);
  expect(clock.waiting()).toBe(0);
});
