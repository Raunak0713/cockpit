import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, rmdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { NotDeliveredError } from "../src/errors.ts";
import { checkFolder, SWEEP_MS } from "../src/sessions.ts";
import { fakeClock } from "./helpers/clock.ts";
import { type Core, type CoreOptions, startCore } from "./helpers/core.ts";
import { PuppetAdapter } from "./helpers/puppet.ts";
import { approval, item, session, tempFolders } from "./helpers/samples.ts";

const folders = tempFolders();
const cores: Core[] = [];
afterAll(async () => {
  for (const core of cores) await core.stop();
  folders.clean();
});

const ALLOW = { decision: "allow_once" } as const;

function start(options: CoreOptions = {}) {
  const clock = fakeClock();
  const agent = new PuppetAdapter();
  const core = startCore(folders.make(), [agent], {
    ...{ schedule: clock.schedule, now: clock.now },
    ...options,
  });
  cores.push(core);
  const puppet = (index = 0) => {
    const found = agent.puppets[index];
    if (!found) throw new Error(`no session ${index} was opened`);
    return found;
  };
  /** The agent reports a new status. */
  const report = (index: number, status: "running" | "idle" | "error") => {
    const { sink, input } = puppet(index);
    sink.emit({ type: "session_status", sessionId: input.sessionId, status });
  };
  const ask = (id: string, questionId = "a", index = 0) =>
    puppet(index).sink.ask(approval(questionId, { sessionId: id }));
  return { ...core, clock, agent, puppet, report, ask };
}

/** Something that goes on until the test ends it. */
function held() {
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  return { wait: () => promise, finish: resolve, fail: reject };
}

describe("checkFolder", () => {
  const root = checkFolder(folders.make(), ["/"]);
  const inside = join(root, "shop");
  mkdirSync(inside);
  const outside = checkFolder(folders.make(), ["/"]);
  writeFileSync(join(root, "file"), "");
  symlinkSync(outside, join(root, "way-out"));
  symlinkSync(inside, join(root, "link"));
  mkdirSync(join(root, "..shop"));

  test("accepts a root and what is inside, and follows links", () => {
    expect(checkFolder(root, [root])).toBe(root);
    expect(checkFolder(inside, ["/does/not/exist", root])).toBe(inside);
    expect(checkFolder(join(root, "link"), [root])).toBe(inside);
    expect(checkFolder(join(root, "..shop"), [root])).toBe(join(root, "..shop"));
  });

  test.each([
    ["a folder that is not there", join(root, "nope"), "That folder does not exist."],
    ["a file", join(root, "file"), "That folder does not exist."],
    ["a relative path", ".", "That folder does not exist."],
    ["a link that leads out", join(root, "way-out"), "That folder is outside"],
    ["a path that climbs out", join(inside, "../.."), "That folder is outside"],
    ["a folder with a similar name", `${root}/..`, "That folder is outside"],
  ])("refuses %s", (_name, folder, message) => {
    expect(() => checkFolder(folder, [root])).toThrow(
      expect.objectContaining({ code: "bad_request", message: expect.stringContaining(message) }),
    );
  });

  test("without roots nothing is allowed", () => {
    expect(() => checkFolder(inside, [])).toThrow("outside");
  });
});

describe("create", () => {
  test("opens an agent and saves the session", async () => {
    const { create, puppet, store, cwd } = start();
    const extra = { model: "m", thinking: "high", approvalMode: "auto_edits", title: " Shop " };
    const session = await create(undefined, extra);
    expect(session).toMatchObject({
      ...{ agent: "pi", nativeId: "native-1", title: "Shop", cwd, status: "idle" },
      ...{ model: "m", thinking: "high", approvalMode: "auto_edits", unread: false },
    });
    expect(store.getSession(session.id)).toEqual(session);
    expect(puppet().input).toEqual({
      ...{ sessionId: session.id, cwd, title: "Shop" },
      ...{ model: "m", thinking: "high", approvalMode: "auto_edits" },
    });
  });

  test("names the session after the prompt, or else the folder", async () => {
    const { create, puppet } = start();
    expect((await create()).title).toBe("shop");
    expect((await create("\n Fix it \nplease")).title).toBe("Fix it");
    expect((await create("x".repeat(61))).title).toBe(`${"x".repeat(59)}…`);
    expect((await create("y".repeat(60))).title).toBe("y".repeat(60));
    expect(puppet(1).calls).toEqual(["send \n Fix it \nplease"]);
    expect((await create()).approvalMode).toBe("ask");
  });

  test("an empty chat is named after its first message, even if the agent can't be told", async () => {
    const { create, hub, sessions, agent } = start();
    const names: unknown[] = [];
    agent.onConfigure = async (patch) => {
      names.push(patch);
      throw new Error("broken");
    };
    const { id } = await create();
    const send = (text: string) =>
      sessions.send(id, { clientMsgId: `cm_${text}`, text, disposition: "auto" });
    expect(await send("\n Fix it \nplease")).toBe("started");
    expect(hub.getSession(id)?.title).toBe("Fix it");
    await send("And now the tests");
    expect(hub.getSession(id)?.title).toBe("Fix it");
    const named = await create(undefined, { title: "Mine" });
    await sessions.send(named.id, { clientMsgId: "cm_1", text: "Hello", disposition: "auto" });
    expect(hub.getSession(named.id)?.title).toBe("Mine");
    expect(names).toEqual([{ title: "Fix it" }]);
  });

  test("a first message that did not arrive names nothing", async () => {
    const { create, hub, sessions, agent } = start();
    const { id } = await create();
    agent.onSend = async () => {
      throw new Error("broken");
    };
    const sent = sessions.send(id, { clientMsgId: "cm_1", text: "Fix it", disposition: "auto" });
    await expect(sent).rejects.toThrow("broken");
    expect(hub.getSession(id)?.title).toBe("shop");
  });

  test.each([
    ["a folder outside the roots", { cwd: "/" }, "bad_request"],
    ["an agent that is not there", { agent: "codex" }, "agent_unavailable"],
    ["pictures", { images: [{ mime: "image/png", base64: "" }] }, "bad_request"],
    ["a resume without saying what", { mode: "resume" }, "bad_request"],
  ])("refuses %s, and leaves no session behind", async (_name, extra, code) => {
    const { create, hub, agent } = start();
    await expect(create(undefined, extra)).rejects.toMatchObject({ code });
    expect(hub.inboxSnapshot().sessions).toEqual([]);
    expect(agent.puppets).toEqual([]);
  });

  test("an agent that can't start leaves no session behind", async () => {
    const { create, hub, agent, sessions } = start({ maxAttached: 1 });
    agent.onAttach = () => Promise.reject(new Error("spawn /secret/path failed"));
    await expect(create()).rejects.toMatchObject({
      code: "agent_unavailable",
      message: "The agent could not be started.",
    });
    expect(hub.inboxSnapshot().sessions).toEqual([]);
    agent.onAttach = async () => undefined;
    const { id } = await create();
    expect((await sessions.attach(id)).status).toBe("idle");
  });

  test("resuming opens the known session again, or adds it", async () => {
    const { create, sessions, hub, puppet, agent } = start();
    const first = await create();
    const again = { mode: "resume", nativeId: first.nativeId };
    expect((await create(undefined, again)).id).toBe(first.id);
    expect(agent.puppets).toHaveLength(1);
    await sessions.detach(first.id);
    expect((await create(undefined, again)).id).toBe(first.id);
    expect(puppet(1).input.nativeId).toBe(first.nativeId);
    const other = await create(undefined, { mode: "resume", nativeId: "from-the-mac" });
    expect(other.nativeId).toBe("from-the-mac");
    expect(hub.inboxSnapshot().sessions).toHaveLength(2);
  });

  test("a known session that can't be opened stays in the list", async () => {
    const { create, sessions, agent, hub } = start();
    const { id, nativeId } = await create();
    await sessions.detach(id);
    agent.onAttach = () => Promise.reject(new Error("gone"));
    await expect(create(undefined, { mode: "resume", nativeId })).rejects.toThrow();
    expect(hub.getSession(id)).toMatchObject({
      status: "error",
      error: "The agent could not be started.",
    });
  });

  test("a first message that fails keeps the session", async () => {
    const { create, agent } = start();
    agent.onSend = () => Promise.reject(new Error("busy"));
    expect(await create("hi")).toMatchObject({
      status: "error",
      error: "The first message could not be sent.",
    });
  });
});

describe("send", () => {
  test("opens a closed session first, and only once for two messages", async () => {
    const { create, send, sessions, puppet, agent, status } = start();
    const { id, nativeId } = await create();
    await sessions.detach(id);
    expect(status(id)).toBe("closed");
    await Promise.all([send(id, "one"), send(id, "two")]);
    expect(agent.puppets).toHaveLength(2);
    expect(puppet(1).input.nativeId).toBe(nativeId);
    expect(puppet(1).calls.sort()).toEqual(["send one", "send two"]);
  });

  test("waits until the old agent has closed", async () => {
    const { create, send, sessions, agent, until, status } = start();
    const { id } = await create();
    const slow = held();
    agent.onDetach = slow.wait;
    const detaching = sessions.detach(id);
    await until(() => status(id) === "closed");
    const sending = send(id, "one");
    await Promise.resolve();
    expect(agent.puppets).toHaveLength(1);
    slow.finish();
    await Promise.all([detaching, sending]);
    expect(agent.puppets).toHaveLength(2);
  });

  test("tells a message that was not sent from one that may have been", async () => {
    const { create, send, agent } = start();
    const { id } = await create();
    agent.onSend = () => Promise.reject(new NotDeliveredError("closed"));
    await expect(send(id, "x")).rejects.toMatchObject({ code: "agent_unavailable" });
    agent.onSend = () => Promise.reject(new Error("pipe"));
    await expect(send(id, "x")).rejects.toThrow("pipe");
  });

  test("refuses an unknown session, and pictures", async () => {
    const { create, send, sessions, puppet } = start();
    await expect(send("s_x", "x")).rejects.toMatchObject({ code: "not_found" });
    await expect(sessions.stop("s_x")).rejects.toMatchObject({ code: "not_found" });
    await expect(sessions.detach("s_x")).rejects.toMatchObject({ code: "not_found" });
    await expect(sessions.attach("s_x")).rejects.toMatchObject({ code: "not_found" });
    const { id } = await create();
    const images = [{ mime: "image/png", base64: "" }];
    const message = { clientMsgId: "c", text: "x", disposition: "auto", images } as const;
    await expect(sessions.send(id, { ...message, images })).rejects.toMatchObject({
      code: "bad_request",
    });
    expect(puppet().calls).toEqual([]);
  });

  test("won't open a folder that has become a way out", async () => {
    const { create, send, sessions, cwd, hub, agent } = start();
    const { id } = await create();
    await sessions.detach(id);
    rmdirSync(cwd);
    symlinkSync("/", cwd);
    await expect(send(id, "x")).rejects.toMatchObject({ code: "bad_request" });
    expect(hub.getSession(id)?.status).toBe("error");
    expect(agent.puppets).toHaveLength(1);
  });
});

describe("what the agent reports", () => {
  test("nothing about another session gets through", async () => {
    const { create, puppet, hub, warnings } = start();
    const first = await create();
    const second = await create();
    const { sink } = puppet(0);
    sink.emit({ type: "session_patch", sessionId: second.id, patch: { title: "mine" } });
    sink.ask(approval("a", { sessionId: second.id }));
    await Promise.resolve();
    expect(hub.getSession(second.id)?.title).toBe("shop");
    expect(hub.pendingApprovals(second.id)).toEqual([]);
    expect(puppet(0).calls).toEqual(["deny a"]);
    expect(warnings()).toEqual(["an agent reported about another session"]);
    expect(first.id).not.toBe(second.id);
  });

  test("one agent can't withdraw another's question", async () => {
    const { create, puppet, ask, hub } = start();
    await create();
    const { id } = await create();
    ask(id, "a", 1);
    puppet(0).sink.withdraw("a", "x");
    expect(hub.pendingApprovals(id)).toHaveLength(1);
    puppet(1).sink.withdraw("a", "x");
    expect(hub.pendingApprovals(id)).toEqual([]);
  });

  test("a session that waits for you doesn't say running", async () => {
    const { create, report, ask, status, approvals, puppet } = start();
    const { id } = await create();
    report(0, "running");
    ask(id);
    report(0, "running");
    expect(status(id)).toBe("needs_you");
    await approvals.resolve("a", ALLOW, "d_1");
    expect(status(id)).toBe("running");
    expect(puppet().calls).toEqual(["allow_once a"]);
  });

  test.each(["idle", "error"] as const)("open questions close before %s", async (end) => {
    const { create, report, ask, status, store, events } = start();
    const { id } = await create();
    ask(id);
    events.length = 0;
    report(0, end);
    expect(store.getApproval("a")?.status).toBe("cancelled");
    expect(status(id)).toBe(end);
    const types = events.map((e) => (e.type === "session_status" ? e.status : e.type));
    expect(types.indexOf("approval_resolved")).toBeLessThan(types.indexOf(end));
  });

  test("the last line and the time follow the run", async () => {
    const { create, report, puppet, hub, clock } = start();
    const { id } = await create();
    clock.advance(5);
    report(0, "running");
    expect(hub.getSession(id)?.updatedAt).toBe(5);
    const say = (text: string, kind: "assistant_text" | "thinking" = "assistant_text") => {
      const { seq: _seq, ...rest } = item("i", 0, { sessionId: id, kind, text, status: "done" });
      puppet().sink.emit({ type: "item_end", sessionId: id, itemId: "i", item: rest });
      return hub.getSession(id)?.lastLine;
    };
    expect(say("one\n two \n\n")).toBe("two");
    expect(say("hm", "thinking")).toBe("two");
    expect(say(" ")).toBe("two");
    expect(say("z".repeat(201))).toBe(`${"z".repeat(199)}…`);
  });

  test("after the agent exits, its leftovers are ignored", async () => {
    const { create, puppet, report, ask, hub, store, agent, send } = start();
    const { id } = await create();
    ask(id);
    puppet().sink.exited("The agent crashed.");
    puppet().sink.exited("Again.");
    report(0, "running");
    ask(id, "b");
    expect(hub.getSession(id)).toMatchObject({ status: "error", error: "The agent crashed." });
    expect([store.getApproval("a")?.status, store.getApproval("b")]).toEqual(["cancelled", null]);
    await send(id, "again");
    expect(agent.puppets).toHaveLength(2);
  });

  test("an agent that exits while it starts is an error", async () => {
    const { create, agent, hub } = start();
    agent.onAttach = async (sink) => sink.exited("No key.");
    await expect(create()).rejects.toMatchObject({ code: "agent_unavailable" });
    expect(hub.inboxSnapshot().sessions).toEqual([]);
    expect(agent.puppets[0]?.calls).toEqual(["detach"]);
  });
});

describe("stop", () => {
  test("closes the questions first, and says no to new ones", async () => {
    const { create, sessions, agent, ask, puppet, store, send, report, status } = start();
    const { id } = await create();
    report(0, "running");
    ask(id);
    const slow = held();
    agent.onStop = slow.wait;
    const stopping = [sessions.stop(id), sessions.stop(id)];
    await Promise.resolve();
    expect(store.getApproval("a")?.status).toBe("cancelled");
    ask(id, "b");
    await Promise.resolve();
    expect(store.getApproval("b")).toBeNull();
    await expect(send(id, "x")).rejects.toMatchObject({ code: "conflict" });
    report(0, "idle");
    slow.finish();
    await Promise.all(stopping);
    expect(puppet().calls).toEqual(["stop", "deny b"]);
    expect(status(id)).toBe("idle");
    await send(id, "x");
    expect(puppet().calls.at(-1)).toBe("send x");
  });

  test("an agent that won't stop is closed", async () => {
    const { create, sessions, agent, report, puppet, status } = start();
    const { id } = await create();
    report(0, "running");
    agent.onStop = () => Promise.reject(new Error("stuck"));
    expect(await sessions.stop(id)).toEqual({ clearedQueue: [] });
    expect(puppet().calls).toEqual(["stop", "detach"]);
    expect(status(id)).toBe("closed");
    expect(await sessions.stop(id)).toEqual({ clearedQueue: [] });
  });

  test("closing a session stops its run, even if the agent can't close neatly", async () => {
    const { create, sessions, agent, report, puppet, status, warnings } = start();
    const { id } = await create();
    report(0, "running");
    agent.onDetach = () => Promise.reject(new Error("stuck"));
    await sessions.detach(id);
    await sessions.detach(id);
    expect(puppet().calls).toEqual(["stop", "detach"]);
    expect(status(id)).toBe("closed");
    expect(warnings()).toEqual(["could not close an agent"]);
  });
});

describe("delete", () => {
  test("stops the run, drops its questions, and only then deletes everything", async () => {
    const { create, sessions, hub, store, puppet, report, ask, agent, pending, send } = start();
    const other = await create();
    const { id, nativeId } = await create("work");
    report(1, "running");
    ask(id, "a", 1);
    await pending(id);
    const closing = held();
    agent.onDetach = closing.wait;
    const gone = sessions.delete(id);
    expect(hub.pendingApprovals(id)).toEqual([]);
    // Nothing is deleted while the agent could still write.
    expect(agent.forgotten).toEqual([]);
    expect(hub.getSession(id)).not.toBeNull();
    await expect(send(id, "wait")).rejects.toThrow("being deleted");
    await expect(sessions.delete(id)).rejects.toThrow("being deleted");
    closing.finish();
    await gone;
    expect(puppet(1).calls).toEqual(["send work", "detach"]);
    expect(agent.forgotten).toEqual([nativeId]);
    expect(store.listSessions().map((each) => each.id)).toEqual([other.id]);
    await expect(send(id, "hi")).rejects.toThrow("no longer available");
    await expect(sessions.delete(id)).rejects.toThrow("no longer available");
    expect(hub.getSession(other.id)?.status).toBe("idle");
  });

  test("works for a closed session, without opening it", async () => {
    const { create, sessions, hub, agent } = start();
    const { id } = await create();
    await sessions.detach(id);
    await sessions.delete(id);
    expect(hub.getSession(id)).toBeNull();
    expect(agent.puppets.length).toBe(1);
  });

  test("waits until an agent that is closing already has closed", async () => {
    const { create, sessions, agent } = start();
    const { id } = await create();
    const closing = held();
    agent.onDetach = closing.wait;
    const closed = sessions.detach(id);
    await Promise.resolve();
    const gone = sessions.delete(id);
    await Promise.resolve();
    expect(agent.forgotten).toEqual([]);
    closing.finish();
    await Promise.all([closed, gone]);
    expect(agent.forgotten.length).toBe(1);
  });

  test("if the agent's part can't be deleted, the session stays and can be tried again", async () => {
    const { create, sessions, hub, agent } = start();
    const { id } = await create();
    agent.onForget = async () => {
      throw new Error("no permission");
    };
    await expect(sessions.delete(id)).rejects.toThrow("This chat could not be deleted.");
    expect(hub.getSession(id)?.status).toBe("closed");
    agent.onForget = async () => undefined;
    await sessions.delete(id);
    expect(hub.getSession(id)).toBeNull();
  });

  test("a session that is still starting does not come back", async () => {
    const { create, sessions, hub, agent, until, puppet } = start();
    const starting = held();
    agent.onAttach = starting.wait;
    const made = create();
    made.catch(() => undefined);
    const { id } = await until(() => hub.inboxSnapshot().sessions[0]);
    const gone = sessions.delete(id);
    starting.finish();
    await gone;
    await expect(made).rejects.toThrow();
    expect(hub.getSession(id)).toBeNull();
    expect(puppet().calls).toEqual(["detach"]);
  });
});

describe("how many agents stay open", () => {
  test("at the limit, the one that was quiet for longest makes room", async () => {
    const { create, status, clock, send } = start({ maxAttached: 2 });
    const first = await create();
    clock.advance(1);
    const second = await create();
    clock.advance(1);
    await send(first.id, "hi");
    clock.advance(1);
    const third = await create();
    expect([first, second, third].map(({ id }) => status(id))).toEqual(["idle", "closed", "idle"]);
  });

  test("never one that is working, waiting or getting a message", async () => {
    const { create, report, ask, agent, send, hub } = start({ maxAttached: 3 });
    await create();
    report(0, "running");
    const waiting = await create();
    ask(waiting.id, "a", 1);
    const third = await create();
    const slow = held();
    agent.onSend = slow.wait;
    const sending = send(third.id, "hi");
    await expect(create()).rejects.toMatchObject({
      code: "conflict",
      message: "All 3 open sessions are busy. Stop one first.",
    });
    expect(hub.inboxSnapshot().sessions).toHaveLength(3);
    slow.finish();
    await sending;
    expect((await create()).status).toBe("idle");
  });

  test("two at once never go over the limit", async () => {
    const { create, agent, hub } = start({ maxAttached: 1 });
    await create();
    await Promise.allSettled([create(), create()]);
    const open = hub.inboxSnapshot().sessions.filter((s) => s.status !== "closed");
    expect(open.length).toBeLessThanOrEqual(1);
    const closed = agent.puppets.filter((p) => p.calls.includes("detach"));
    expect(agent.puppets.length - closed.length).toBe(1);
  });

  test("an idle session closes after the set time, a busy one doesn't", async () => {
    const { create, clock, status, report } = start({ idleDetachMinutes: 2 });
    const quiet = await create();
    const busy = await create();
    report(1, "running");
    clock.advance(2 * 60_000 - SWEEP_MS);
    expect(status(quiet.id)).toBe("idle");
    clock.advance(SWEEP_MS);
    expect([status(quiet.id), status(busy.id)]).toEqual(["closed", "running"]);
    report(1, "idle");
    clock.advance(60_000);
    expect(status(busy.id)).toBe("idle");
    clock.advance(60_000);
    expect(status(busy.id)).toBe("closed");
  });

  test("with 0 minutes they stay open", async () => {
    const { create, clock, status } = start({ idleDetachMinutes: 0 });
    const { id } = await create();
    clock.advance(24 * 60 * 60_000);
    expect(status(id)).toBe("idle");
  });
});

describe("shutdown", () => {
  test("closes every agent, and nothing opens after it", async () => {
    const { create, sessions, puppet, report, ask, status, clock, store, send } = start();
    const first = await create();
    const second = await create();
    report(0, "running");
    ask(second.id, "a", 1);
    await sessions.shutdown();
    expect([puppet(0).calls, puppet(1).calls]).toEqual([["detach"], ["detach"]]);
    expect([status(first.id), status(second.id)]).toEqual(["closed", "closed"]);
    expect(store.getApproval("a")?.status).toBe("cancelled");
    expect(clock.waiting()).toBe(0);
    await expect(send(first.id, "x")).rejects.toMatchObject({ code: "agent_unavailable" });
  });

  test("an agent that is still starting is closed as well", async () => {
    const { create, sessions, agent, until } = start();
    const slow = held();
    agent.onAttach = slow.wait;
    const creating = create().catch((error: Error) => error.message);
    await until(() => agent.puppets.length === 1);
    const stopping = sessions.shutdown();
    slow.finish();
    await stopping;
    expect(await creating).toBe("The agent could not be started.");
    expect(agent.puppets[0]?.calls).toEqual(["detach"]);
  });

  test("an answer to a session that is not open goes nowhere", async () => {
    const { sessions } = start();
    const answer = sessions.deliver(approval("a"), ALLOW);
    await expect(answer).rejects.toBeInstanceOf(NotDeliveredError);
  });
});

describe("after a crash", () => {
  test("nothing stays open, and a run that was cut off says so", () => {
    const { hub, sessions, items, events } = start();
    for (const status of [
      "running",
      "needs_you",
      "idle",
      "connecting",
      "error",
      "closed",
    ] as const) {
      const extra = status === "error" ? { error: "The model refused." } : {};
      hub.emit({ type: "session_upsert", session: session(status, { status, ...extra }) });
    }
    const { seq: _seq, ...open } = item("i_1", 0, { sessionId: "running", status: "streaming" });
    hub.emit({ type: "item_start", item: open });
    hub.emit({ type: "approval_request", approval: approval("a_1", { sessionId: "needs_you" }) });
    const before = events.length;

    sessions.recover();
    const after = hub.inboxSnapshot();
    expect(after.approvals).toEqual([]);
    expect(Object.fromEntries(after.sessions.map((s) => [s.id, s.status]))).toEqual({
      ...{ running: "closed", needs_you: "closed", idle: "closed", connecting: "closed" },
      ...{ error: "error", closed: "closed" },
    });
    expect(hub.getSession("error")?.error).toBe("The model refused.");
    const notice = {
      ...{ kind: "notice", status: "done" },
      notice: {
        code: "restarted",
        text: "Cockpit restarted during this run.",
        severity: "warn",
      },
    };
    expect(items("running")).toMatchObject([{ id: "i_1", status: "error", text: "i_1" }, notice]);
    expect(items("needs_you")).toMatchObject([notice]);
    for (const id of ["idle", "connecting", "error", "closed"]) expect(items(id)).toEqual([]);

    const count = events.length;
    expect(count).toBeGreaterThan(before);
    sessions.recover();
    expect(events).toHaveLength(count);
  });

  test("new limits count from then on", async () => {
    const { create, sessions, hub, roots } = start();
    const { id } = await create();
    sessions.configure({ roots: [roots], maxAttached: 1, idleDetachMinutes: 0 });
    await create();
    expect(hub.getSession(id)?.status).toBe("closed");
    sessions.configure({ roots: [], maxAttached: 1, idleDetachMinutes: 0 });
    expect(create()).rejects.toThrow("outside the ones Cockpit may use");
    expect(await sessions.folders()).toEqual([]);
  });

  test("the list of folders follows the allowed roots", async () => {
    const { sessions, cwd, roots } = start();
    expect(await sessions.folders()).toEqual([{ path: cwd, name: "shop" }]);
    sessions.configure({ roots: [], maxAttached: 8, idleDetachMinutes: 0 });
    expect(await sessions.folders()).toEqual([]);
    sessions.configure({ roots: [roots], maxAttached: 8, idleDetachMinutes: 0 });
    expect(await sessions.folders()).toHaveLength(1);
  });
});
