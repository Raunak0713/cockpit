import { Database } from "bun:sqlite";
import { afterAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { type DaemonEvent, isInboxSnapshot, isItemsPage } from "@cockpit/protocol";
import type { NewEvent } from "../src/events.ts";
import { Hub, JOIN_MS, PAGE_ITEMS, SAVE_MS, SEQ_BLOCK } from "../src/hub.ts";
import { MIGRATIONS } from "../src/migrations.ts";
import { Store } from "../src/store.ts";
import { fakeClock } from "./helpers/clock.ts";
import { approval, item, quietLog, session, tempFolders } from "./helpers/samples.ts";

const folders = tempFolders();
afterAll(folders.clean);

const HEALTH = { available: true };
const AGENTS = { pi: HEALTH, codex: HEALTH, claude: HEALTH };
const DENY = { decision: "deny", by: "phone", at: 9 } as const;

function start(
  options: {
    path?: string;
    ringSize?: number;
    migrations?: readonly string[];
    empty?: boolean;
  } = {},
) {
  const path = options.path ?? join(folders.make(), "state.db");
  const { log, warnings } = quietLog();
  const clock = fakeClock();
  const store = new Store({ path, log, migrations: options.migrations ?? MIGRATIONS });
  const hub = new Hub({ store, log, ringSize: options.ringSize ?? 100, schedule: clock.schedule });
  const events: DaemonEvent[] = [];
  hub.subscribe((event) => void events.push(event));
  if (!options.empty && !options.path) hub.emit({ type: "session_upsert", session: session() });
  const say = (delta: string, itemId = "i", sessionId = "s_1") =>
    hub.emit({ type: "item_delta", sessionId, itemId, delta, channel: "text" });
  const begin = (id = "i", sessionId = "s_1") => {
    const { seq: _seq, ...rest } = item(id, 0, { sessionId, status: "streaming", text: "" });
    hub.emit({ type: "item_start", item: rest });
  };
  const end = (
    id = "i",
    text = "all",
    kind: "assistant_text" | "user_message" = "assistant_text",
  ) =>
    hub.emit({
      type: "item_end",
      sessionId: "s_1",
      itemId: id,
      item: { id, sessionId: "s_1", kind, createdAt: 1, status: "done", text },
    });
  const ask = (id: string, createdAt: number) =>
    hub.emit({ type: "approval_request", approval: approval(id, { createdAt }) });
  const close = (id: string, decision: "deny" | "expired" | "cancel" = "deny") =>
    hub.emit({
      type: "approval_resolved",
      approvalId: id,
      sessionId: "s_1",
      resolution: { ...DENY, decision },
    });
  /** Short descriptions of everything sent since the last call. */
  const sent = () =>
    events.splice(0).map((e) => {
      if (e.type === "item_delta") return `${e.itemId}+${e.delta}`;
      if (e.type === "session_patch") return `patch ${JSON.stringify(e.patch)}`;
      return e.type;
    });
  const text = (id = "i") => hub.itemsPage("s_1").items.find((i) => i.id === id)?.text;
  /** As after a crash: no close, and nothing that was planned happens. */
  const crash = () => {
    clock.drop();
    return start({ ...options, path });
  };
  return {
    ...{
      path,
      store,
      hub,
      clock,
      events,
      warnings,
      say,
      begin,
      end,
      ask,
      close,
      sent,
      text,
      crash,
    },
  };
}

test("uses the limits from the plan", () => {
  expect([SEQ_BLOCK, JOIN_MS, SAVE_MS, PAGE_ITEMS]).toEqual([1_000, 30, 250, 100]);
});

test("a new daemon has no sessions and knows of no agents", () => {
  const { hub, store } = start({ empty: true });
  const agents = {
    pi: { available: false },
    codex: { available: false },
    claude: { available: false },
  };
  const empty = { daemonId: store.daemonId, seq: 0, sessions: [], approvals: [], agents };
  expect(hub.inboxSnapshot()).toEqual(empty);
  expect(hub.healthy).toBe(true);
});

describe("numbering", () => {
  test("every event takes the next number, text included", () => {
    const { events, begin, say, end, clock } = start();
    begin();
    say("a");
    clock.advance(JOIN_MS);
    end();
    expect(events.map((e) => e.seq)).toEqual([1, 2, 3, 4, 5]);
  });

  test("a crash never leads to a number being used twice", () => {
    const first = start();
    expect(first.hub.currentSeq).toBe(1);
    const second = first.crash();
    expect(second.hub.currentSeq).toBe(SEQ_BLOCK);
    second.hub.markRead("s_1");
    expect(second.hub.currentSeq).toBe(SEQ_BLOCK);
    second.begin();
    expect(second.events[0]?.seq).toBe(SEQ_BLOCK + 1);
    expect(second.crash().hub.currentSeq).toBe(2 * SEQ_BLOCK);
  });

  test("a block is reserved only when the last one is used up", () => {
    const { hub, store } = start({ ringSize: 5 });
    const status: NewEvent = { type: "daemon_status", connected: true, agents: AGENTS };
    for (let i = hub.currentSeq; i < SEQ_BLOCK; i++) hub.emit(status);
    expect(hub.currentSeq).toBe(SEQ_BLOCK);
    expect(store.getKv("seq_reserved")).toBe(String(SEQ_BLOCK));
    hub.emit(status);
    expect(store.getKv("seq_reserved")).toBe(String(2 * SEQ_BLOCK));
  });

  test("refuses to start with a damaged counter", () => {
    const first = start();
    first.store.setKv("seq_reserved", "12x");
    expect(() => first.crash()).toThrow("The saved event counter is damaged");
  });
});

describe("streaming text", () => {
  test("text that arrives together goes out as one event", () => {
    const { begin, say, sent, text, clock } = start();
    begin();
    sent();
    say("a");
    say("b");
    clock.advance(JOIN_MS - 1);
    expect(sent()).toEqual([]);
    expect(text()).toBe("");
    say("c");
    clock.advance(1);
    expect(sent()).toEqual(["i+abc"]);
    say("d");
    clock.advance(JOIN_MS);
    expect(sent()).toEqual(["i+d"]);
    expect(text()).toBe("abcd");
  });

  test("anything else in the same session sends the waiting text first", () => {
    const { hub, begin, say, end, sent, clock } = start();
    hub.emit({ type: "session_upsert", session: session("s_2") });
    begin();
    begin("j");
    sent();
    say("a");
    say("b", "j");
    hub.emit({ type: "session_status", sessionId: "s_2", status: "running" });
    expect(sent()).toEqual(["i+a", "session_status"]);
    end("j");
    expect(sent()).toEqual(["j+b", "item_end", 'patch {"unread":true}']);
    clock.advance(JOIN_MS);
    expect(sent()).toEqual([]);
  });

  test("a replaced session and an approval also wait for the text before them", () => {
    const { hub, begin, say, ask, sent } = start();
    begin();
    sent();
    say("a");
    hub.emit({ type: "session_upsert", session: session() });
    say("b");
    ask("a_1", 1);
    expect(sent().slice(0, 4)).toEqual(["i+a", "session_upsert", "i+b", "approval_request"]);
  });

  test("text and thinking are not joined with each other", () => {
    const { hub, begin, say, events, clock } = start();
    begin();
    say("a");
    hub.emit({
      type: "item_delta",
      sessionId: "s_1",
      itemId: "i",
      delta: "b",
      channel: "thinking",
    });
    clock.advance(JOIN_MS);
    expect(events.slice(-2)).toMatchObject([
      { delta: "a", channel: "text" },
      { delta: "b", channel: "thinking" },
    ]);
  });

  test("is written at most every 250 ms, and when the item ends", () => {
    const { store, begin, say, end, clock } = start();
    begin();
    say("a");
    clock.advance(JOIN_MS);
    say("b");
    clock.advance(SAVE_MS - 1);
    expect(store.getItem("i")?.text).toBe("");
    clock.advance(1);
    expect(store.getItem("i")?.text).toBe("ab");
    say("c");
    end("i", "abc.");
    expect(store.getItem("i")).toMatchObject({ text: "abc.", status: "done", seq: 2 });
    clock.advance(SAVE_MS);
    expect(clock.waiting()).toBe(0);
    expect(store.getItem("i")?.text).toBe("abc.");
  });

  test("closing sends and saves what waits", () => {
    const { hub, store, begin, say, sent, clock } = start();
    begin();
    say("a");
    clock.advance(JOIN_MS);
    say("b");
    sent();
    hub.close();
    expect(sent()).toEqual(["i+b"]);
    expect(store.getItem("i")?.text).toBe("ab");
    expect(clock.waiting()).toBe(0);
  });

  test("an ended item takes no more text, even if it still says it is streaming", () => {
    const { hub, begin, say, sent, clock } = start();
    begin();
    const { seq: _seq, ...rest } = item("i", 0, { status: "streaming" });
    hub.emit({ type: "item_end", sessionId: "s_1", itemId: "i", item: rest });
    sent();
    say("late");
    clock.advance(JOIN_MS);
    expect(sent()).toEqual([]);
  });

  test("text for an item that is not streaming is dropped", () => {
    const { begin, say, end, sent, warnings, clock } = start();
    begin();
    end();
    sent();
    for (const id of ["i", "nope"]) {
      say("late", id);
      clock.advance(JOIN_MS);
    }
    begin("j");
    say("x", "j", "s_2");
    clock.advance(JOIN_MS);
    expect(sent()).toEqual(["item_start"]);
    expect(warnings()).toEqual(Array(3).fill("dropped an event that does not fit"));
  });
});

describe("state", () => {
  test("a snapshot has everything up to its seq and nothing after it", () => {
    const { hub, begin, say, ask, clock } = start();
    hub.emit({ type: "session_upsert", session: session("s_2", { updatedAt: 9_000 }) });
    hub.emit({ type: "daemon_status", connected: true, agents: AGENTS });
    begin();
    say("sent");
    clock.advance(JOIN_MS);
    ask("a_1", 1);
    say(" waiting");
    const snapshot = hub.inboxSnapshot();
    expect(isInboxSnapshot(snapshot)).toBe(true);
    expect(snapshot.seq).toBe(hub.currentSeq);
    expect(snapshot.sessions.map((s) => s.id)).toEqual(["s_2", "s_1"]);
    expect(snapshot.approvals.map((a) => a.id)).toEqual(["a_1"]);
    expect(snapshot.agents).toEqual(AGENTS);
    const page = hub.itemsPage("s_1");
    expect(isItemsPage(page)).toBe(true);
    expect(page).toMatchObject({ seq: snapshot.seq, hasMore: false, items: [{ text: "sent" }] });
  });

  test("pages through items", () => {
    const { hub, end } = start();
    for (const id of ["a", "b", "c"]) end(id);
    const newest = hub.itemsPage("s_1", null, 2);
    expect(newest.items.map((i) => i.id)).toEqual(["b", "c"]);
    expect(newest.hasMore).toBe(true);
    expect(hub.itemsPage("s_1", newest.items[0]?.seq, 2).items.map((i) => i.id)).toEqual(["a"]);
  });

  test("survives a restart", () => {
    const first = start();
    first.hub.emit({ type: "session_patch", sessionId: "s_1", patch: { model: "m" } });
    first.ask("a_1", 1);
    const before = first.hub.inboxSnapshot();
    const after = first.crash().hub.inboxSnapshot();
    expect(after).toEqual({ ...before, seq: SEQ_BLOCK });
    expect(after.sessions[0]?.pendingApprovalId).toBe("a_1");
  });

  test("status and patches change only what they name", () => {
    const { hub } = start();
    const now = () => hub.getSession("s_1");
    const status = (value: "error" | "idle", extra = {}) =>
      hub.emit({ type: "session_status", sessionId: "s_1", status: value, ...extra });
    status("error", { error: "broke", lastLine: "hm" });
    expect(now()).toMatchObject({ status: "error", error: "broke", lastLine: "hm" });
    status("error");
    expect(now()?.error).toBe("broke");
    status("idle");
    expect(now()).toMatchObject({ status: "idle", lastLine: "hm" });
    expect(now()).not.toHaveProperty("error");
    const patch = { title: "New", lastLine: null, pendingApprovalId: "fake" };
    hub.emit({ type: "session_patch", sessionId: "s_1", patch });
    expect(now()?.title).toBe("New");
    expect(now()).not.toHaveProperty("lastLine");
    expect(now()).not.toHaveProperty("pendingApprovalId");
  });

  test("an update reaches streaming and finished items, but can't move them", () => {
    const { hub, store, begin, end, events } = start();
    const update = (patch: object) =>
      hub.emit({ type: "item_update", sessionId: "s_1", itemId: "i", patch });
    begin();
    update({ durationMs: 1, id: "x", seq: 99, sessionId: "s_9" });
    expect(events.at(-1)).toMatchObject({ patch: { durationMs: 1 } });
    expect(hub.itemsPage("s_1").items[0]).toMatchObject({ id: "i", seq: 2, durationMs: 1 });
    end();
    update({ durationMs: 2 });
    expect(store.getItem("i")).toMatchObject({ id: "i", seq: 2, durationMs: 2, text: "all" });
  });

  test("the session points at its oldest open approval, and only one answer counts", () => {
    const { hub, store, ask, close, sent } = start();
    const pending = () => hub.getSession("s_1")?.pendingApprovalId;
    ask("a_2", 2);
    ask("a_1", 1);
    ask("a_3", 3);
    expect(pending()).toBe("a_1");
    close("a_1", "cancel");
    expect(pending()).toBe("a_2");
    close("a_2", "expired");
    close("a_3");
    expect(pending()).toBeUndefined();
    expect(["a_1", "a_2", "a_3"].map((id) => store.getApproval(id)?.status)).toEqual([
      "cancelled",
      "expired",
      "resolved",
    ]);
    sent();
    close("a_3");
    expect(sent()).toEqual([]);
  });

  test("a secret answer is neither saved nor sent", () => {
    const { hub, events } = start();
    const questions = [{ id: "q", question: "Password?", isSecret: true }];
    hub.emit({
      type: "approval_request",
      approval: approval("a_1", { kind: "question", questions }),
    });
    hub.emit({
      type: "approval_resolved",
      approvalId: "a_1",
      sessionId: "s_1",
      resolution: { ...DENY, decision: "allow_once", answers: { q: ["hunter2"] } },
    });
    expect(events.at(-1)?.type).toBe("approval_resolved");
    expect(JSON.stringify(events)).not.toContain("hunter2");
  });

  test("a removed session takes its items and approvals with it, for good", () => {
    const first = start();
    first.begin();
    first.say("half");
    first.ask("a_1", 1);
    first.hub.emit({ type: "session_removed", sessionId: "s_1" });
    expect(first.hub.inboxSnapshot()).toMatchObject({ sessions: [], approvals: [] });
    expect(first.store.getItem("i")?.text).toBe("half");
    expect(first.store.getApproval("a_1")?.status).toBe("cancelled");
    first.sent();
    first.say("late");
    first.clock.advance(SAVE_MS);
    first.end();
    expect(first.sent()).toEqual([]);
    expect(first.crash().hub.inboxSnapshot()).toMatchObject({ sessions: [], approvals: [] });
  });

  test("drops events that make no sense, and carries on", () => {
    const { hub, sent, warnings, begin } = start();
    sent();
    const { seq: _seq, ...lost } = item("x", 0, { sessionId: "s_9" });
    const nonsense = [
      { type: "session_status", sessionId: "s_9", status: "idle" },
      { type: "session_status", sessionId: "s_1", status: "dancing" },
      { type: "session_patch", sessionId: "s_9", patch: {} },
      { type: "item_start", item: lost },
      { type: "item_end", sessionId: "s_1", itemId: "x", item: lost },
      { type: "item_update", sessionId: "s_1", itemId: "x", patch: {} },
      { type: "approval_request", approval: approval("a_1", { sessionId: "s_9" }) },
      { type: "approval_request", approval: approval("a_1", { status: "resolved" }) },
      { type: "approval_resolved", approvalId: "a_9", sessionId: "s_1", resolution: DENY },
      { type: "session_removed", sessionId: "s_9" },
      { type: "from_the_future", sessionId: "s_1" },
    ] as NewEvent[];
    for (const event of nonsense) hub.emit(event);
    expect(sent()).toEqual([]);
    expect(warnings().length).toBe(nonsense.length);
    expect(hub.currentSeq).toBe(1);
    begin();
    expect(sent()).toEqual(["item_start"]);
  });

  test("an event can't be changed after it was sent in", () => {
    const { hub } = start({ empty: true });
    const mine = session();
    hub.emit({ type: "session_upsert", session: mine });
    mine.title = "changed";
    expect(hub.getSession("s_1")?.title).toBe("Fruit shop");
  });
});

describe("unread", () => {
  const unread = (hub: Hub) => hub.getSession("s_1")?.unread;

  test("is set once when something happens that nobody sees", () => {
    const { hub, begin, end, ask, sent } = start();
    begin();
    end("mine", "hello", "user_message");
    expect(unread(hub)).toBe(false);
    sent();
    end();
    ask("a_1", 1);
    expect(sent()).toEqual(["item_end", 'patch {"unread":true}', "approval_request"]);
  });

  test("is set by an approval, an error and a finished item that never streamed", () => {
    const { seq: _seq, ...notice } = item("n", 0, { kind: "notice", status: "done" });
    const news: NewEvent[] = [
      { type: "approval_request", approval: approval("a_1") },
      { type: "session_status", sessionId: "s_1", status: "error" },
      { type: "item_start", item: notice },
    ];
    for (const event of news) {
      const { hub } = start();
      hub.emit({ type: "session_status", sessionId: "s_1", status: "running" });
      hub.emit({ type: "item_start", item: { ...notice, id: "m", kind: "user_message" } });
      expect(unread(hub)).toBe(false);
      hub.emit(event);
      expect(unread(hub)).toBe(true);
    }
  });

  test("stays clear while a phone has the session open, and clears when one opens it", () => {
    const { hub, end, sent } = start();
    hub.setOnScreen("phone", "s_1");
    hub.setOnScreen("tablet", "s_2");
    end("a");
    expect(unread(hub)).toBe(false);
    hub.setOnScreen("phone", null);
    end("b");
    expect(unread(hub)).toBe(true);
    sent();
    hub.setOnScreen("phone", "s_1");
    hub.markRead("s_1");
    expect(sent()).toEqual(['patch {"unread":false}']);
  });
});

describe("resume", () => {
  test("a client that is up to date gets nothing", () => {
    const { hub } = start();
    expect(hub.resume(hub.currentSeq)).toEqual({ type: "replay", events: [] });
  });

  test("a client that missed events still in the ring gets exactly those", () => {
    const { hub, events, end } = start({ ringSize: 3 });
    for (const id of ["a", "b", "c"]) end(id);
    expect(hub.currentSeq).toBe(5);
    expect(hub.resume(2)).toEqual({ type: "replay", events: events.slice(2) });
    expect(hub.resume(4)).toEqual({ type: "replay", events: events.slice(4) });
  });

  test("a client that missed more than the ring holds has to start again", () => {
    const { hub, end } = start({ ringSize: 3 });
    for (const id of ["a", "b", "c"]) end(id);
    expect(hub.resume(1)).toEqual({ type: "resync", fromSeq: 5, reason: "too far behind" });
  });

  test("after a restart the ring is empty, so a client that is behind starts again", () => {
    const { hub } = start().crash();
    expect(hub.resume(1)).toMatchObject({ type: "resync", reason: "too far behind" });
  });

  test("a client ahead of the daemon has to start again", () => {
    const { hub } = start();
    expect(hub.resume(2)).toEqual({ type: "resync", fromSeq: 1, reason: "ahead of the daemon" });
  });
});

describe("subscribers", () => {
  test("one that throws does not affect the others, and one that left gets nothing", () => {
    const { hub, warnings, sent, begin } = start();
    const late: string[] = [];
    const leave = hub.subscribe(() => {
      throw new Error("oops");
    });
    hub.subscribe((event) => void late.push(event.type));
    sent();
    begin();
    expect(sent()).toEqual(["item_start"]);
    expect(late).toEqual(["item_start"]);
    leave();
    begin("j");
    expect(warnings()).toEqual(["a subscriber failed"]);
  });

  test("see events in order, even when one of them causes another event", () => {
    const { hub, begin } = start();
    hub.subscribe((event) => {
      if (event.type === "item_start")
        hub.emit({ type: "session_status", sessionId: "s_1", status: "running" });
    });
    const seen: number[] = [];
    hub.subscribe((event) => void seen.push(event.seq));
    begin();
    expect(seen).toEqual([2, 3]);
  });
});

describe("when saving fails", () => {
  // The page limit makes SQLite answer as if the disk were full.
  const full = { migrations: [...MIGRATIONS, "PRAGMA max_page_count = 60"] };
  const big = "x".repeat(1_000_000);

  test("nothing is sent or changed, and it recovers", () => {
    const { hub, end, sent, warnings } = start(full);
    sent();
    end("big", big);
    expect(sent()).toEqual([]);
    expect(hub.currentSeq).toBe(1);
    expect(hub.itemsPage("s_1").items).toEqual([]);
    expect(hub.healthy).toBe(false);
    expect(warnings()).toEqual(["could not save"]);
    end("small");
    expect(sent()).toEqual(["item_end", 'patch {"unread":true}']);
    expect(hub.healthy).toBe(true);
  });

  test("streaming text is kept and tried again", () => {
    const { hub, store, begin, say, clock, path } = start();
    begin();
    say("a");
    clock.advance(JOIN_MS);
    const other = new Database(path);
    other.run("ALTER TABLE items RENAME TO gone");
    clock.advance(SAVE_MS);
    expect(hub.healthy).toBe(false);
    say("b");
    clock.advance(JOIN_MS);
    expect(hub.healthy).toBe(false);
    other.run("ALTER TABLE gone RENAME TO items");
    other.close();
    clock.advance(SAVE_MS);
    expect(hub.healthy).toBe(true);
    expect(store.getItem("i")?.text).toBe("ab");
  });
});

describe("what emit returns", () => {
  test("says whether the event was sent", () => {
    const { hub, ask } = start();
    expect(hub.emit({ type: "session_status", sessionId: "s_1", status: "running" })).toBe(true);
    expect(hub.emit({ type: "session_status", sessionId: "s_9", status: "running" })).toBe(false);
    const text = { sessionId: "s_1", itemId: "i", delta: "x", channel: "text" } as const;
    expect(hub.emit({ type: "item_delta", ...text })).toBe(true);
    expect(ask("a", 1)).toBe(true);
    expect(hub.emit({ type: "daemon_status", connected: true, agents: AGENTS })).toBe(true);
  });

  test("lists the open approvals of one session", () => {
    const { hub, ask, close } = start();
    hub.emit({ type: "session_upsert", session: session("s_2") });
    ask("b", 2);
    ask("a", 1);
    hub.emit({ type: "approval_request", approval: approval("c", { sessionId: "s_2" }) });
    expect(hub.pendingApprovals("s_1").map((a) => a.id)).toEqual(["a", "b"]);
    close("a");
    expect(hub.pendingApprovals("s_1").map((a) => a.id)).toEqual(["b"]);
  });
});
