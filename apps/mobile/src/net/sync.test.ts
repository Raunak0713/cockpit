import { describe, expect, test } from "bun:test";
import type { DaemonEvent, InboxSnapshot, ItemsPage, ServerFrame } from "@cockpit/protocol";
import { fakeClock } from "../../../../packages/daemon/test/helpers/clock.ts";
import { approval, item, session } from "../../../../packages/daemon/test/helpers/samples.ts";
import { MAX_OPEN_SESSIONS, RELOAD_WAIT_MS, Sync } from "./sync.ts";

const agent = { available: true };
const agents = { pi: agent, codex: agent, claude: agent };
const hello = (id = "d_1"): ServerFrame => ({
  ...{ type: "hello", seq: 1, time: 1, agents, daemon: { id, name: "My Mac", version: "1" } },
});
const resync: ServerFrame = { type: "resync", fromSeq: 1 };
const beat: ServerFrame = { type: "heartbeat", seq: 1, at: 1 };
const inbox = (seq: number, ...ids: string[]): InboxSnapshot => ({
  ...{ daemonId: "d_1", seq, agents, approvals: [], sessions: ids.map((id) => session(id)) },
});
const page = (seq: number, ...texts: string[]): ItemsPage => ({
  ...{ seq, hasMore: false, items: texts.map((text) => item(text, 1, { text })) },
});
const say = (seq: number, text: string, sessionId = "s_1"): DaemonEvent => ({
  ...{ seq, type: "item_end", sessionId, itemId: text, item: item(text, seq, { sessionId, text }) },
});
const title = (seq: number, to: string): DaemonEvent => ({
  ...{ seq, type: "session_patch", sessionId: "s_1", patch: { title: to } },
});

/** Every request waits until the test answers it. */
function start() {
  const clock = fakeClock();
  type Ask = { what: string; answer: (value: unknown) => Promise<void>; fail: () => Promise<void> };
  const asked: Ask[] = [];
  let changes = 0;
  const ask = <T>(what: string) =>
    new Promise<T>((resolve, reject) => {
      const settle = async (act: () => void) => {
        act();
        for (let n = 0; n < 10; n++) await Promise.resolve();
      };
      asked.push({
        what,
        answer: (value) => settle(() => resolve(value as T)),
        fail: () => settle(() => reject(new Error("offline"))),
      });
    });
  const sync = new Sync({
    loadInbox: () => ask("inbox"),
    loadItems: (id, before) => ask(before === undefined ? id : `${id} before ${before}`),
    onChange: () => {
      changes += 1;
    },
    schedule: clock.schedule,
  });
  /** The oldest request that is still open. */
  const next = (what: string): Ask => {
    const first = asked.shift();
    if (first?.what !== what) throw new Error(`asked for ${first?.what}, not ${what}`);
    return first;
  };
  const texts = (id = "s_1") => sync.state.itemsBySession[id]?.map(({ text }) => text);
  const titleNow = () => sync.state.sessions.s_1?.title;
  const load = async (seq = 10, ...ids: string[]) => {
    sync.take(hello());
    sync.take(resync);
    await next("inbox").answer(inbox(seq, ...(ids.length > 0 ? ids : ["s_1"])));
  };
  const open = async (id: string, content: ItemsPage) => {
    const done = sync.openSession(id);
    await Promise.resolve();
    await next(id).answer(content);
    await done;
  };
  return { clock, asked, sync, next, texts, titleNow, load, open, changes: () => changes };
}

describe("the inbox", () => {
  test("is there after the first load, and follows events from then on", async () => {
    const { sync, next, titleNow, changes } = start();
    sync.take(hello());
    expect(sync.state.agents).toEqual(agents);
    sync.take(resync);
    sync.take(beat);
    expect([sync.hasLoaded, sync.state.sessions]).toEqual([false, {}]);
    const before = changes();
    const answer = { ...inbox(10, "s_1"), approvals: [approval("a_1")] };
    await next("inbox").answer(answer);
    expect(changes()).toBe(before + 1);
    expect([sync.hasLoaded, sync.state.lastSeq]).toEqual([true, 10]);
    expect(Object.keys(sync.state.approvals)).toEqual(["a_1"]);
    sync.take(title(11, "New"));
    expect([titleNow(), sync.state.lastSeq]).toEqual(["New", 11]);
    expect(changes()).toBe(before + 2);
  });

  test("is complete without a load when nothing was missed", () => {
    const { sync, asked } = start();
    sync.take(hello());
    expect(sync.hasLoaded).toBe(false);
    sync.take(beat);
    expect([sync.hasLoaded, asked.length]).toEqual([true, 0]);
  });

  test("events that are repeated, late or unknown change nothing", async () => {
    const { sync, load, titleNow } = start();
    await load(10);
    sync.take(title(12, "New"));
    sync.take(title(12, "Again"));
    sync.take(title(11, "Late"));
    sync.take({ type: "from the future" } as unknown as ServerFrame);
    expect([titleNow(), sync.state.lastSeq]).toEqual(["New", 12]);
    sync.take({ type: "from the future", seq: 13 } as unknown as ServerFrame);
    expect(sync.state.lastSeq).toBe(13);
  });

  test("what happens during a load is added after it, unless it is part of it", async () => {
    const { sync, next, titleNow } = start();
    sync.take(hello());
    sync.take(resync);
    sync.take(title(10, "Part of it"));
    await next("inbox").answer(inbox(10, "s_1"));
    expect(titleNow()).toBe("Fruit shop");
    sync.take(resync);
    sync.take(title(12, "After it"));
    expect(titleNow()).toBe("Fruit shop");
    await next("inbox").answer(inbox(11, "s_1"));
    expect([titleNow(), sync.state.lastSeq]).toEqual(["After it", 12]);
  });

  test("a load that fails is tried again two seconds later", async () => {
    const { sync, clock, next, asked, load } = start();
    await load(10);
    sync.take(resync);
    await next("inbox").fail();
    clock.advance(RELOAD_WAIT_MS - 1);
    expect(asked.length).toBe(0);
    clock.advance(1);
    await next("inbox").answer(inbox(20));
    expect([RELOAD_WAIT_MS, sync.state.lastSeq, clock.waiting()]).toEqual([2_000, 20, 0]);
  });

  test("a load from a lost connection doesn't count, and isn't tried again", async () => {
    const { sync, clock, next, load, titleNow } = start();
    await load(10);
    sync.take(resync);
    sync.lineLost();
    await next("inbox").answer(inbox(20));
    expect([sync.state.lastSeq, titleNow()]).toEqual([10, "Fruit shop"]);
    sync.take(resync);
    sync.lineLost();
    await next("inbox").fail();
    expect(clock.waiting()).toBe(0);
    sync.take(resync);
    await next("inbox").fail();
    sync.lineLost();
    expect(clock.waiting()).toBe(0);
    sync.take(title(11, "Live again"));
    expect(titleNow()).toBe("Live again");
  });

  test("another daemon means starting from nothing", async () => {
    const { sync, load, open } = start();
    await load(10);
    await open("s_1", page(10, "a"));
    sync.take(hello());
    expect([sync.hasLoaded, sync.state.lastSeq]).toEqual([true, 10]);
    sync.take(hello("d_9"));
    expect(sync.state).toMatchObject({ sessions: {}, itemsBySession: {}, lastSeq: 0, agents });
    expect(sync.hasLoaded).toBe(false);
  });
});

describe("the older part of a timeline", () => {
  const old = (seq: number, hasMore: boolean, ...seqs: number[]): ItemsPage => ({
    ...{ seq, hasMore, items: seqs.map((n) => item(`i_${n}`, n, { text: `old ${n}` })) },
  });
  const ended = (seq: number, n: number): DaemonEvent => ({
    ...{ seq, type: "item_end", sessionId: "s_1", itemId: `i_${n}` },
    item: item(`i_${n}`, n, { text: `new ${n}` }),
  });

  test("is added in front, until there is nothing before it", async () => {
    const { sync, load, open, next, texts, asked } = start();
    await load(10);
    await sync.loadOlder("s_1");
    await open("s_1", old(10, true, 8, 9));
    expect(sync.hasOlder("s_1")).toBe(true);
    const done = sync.loadOlder("s_1");
    await sync.loadOlder("s_1");
    expect(asked.length).toBe(1);
    await next("s_1 before 8").answer(old(10, false, 2, 3));
    await done;
    expect(texts()).toEqual(["old 2", "old 3", "old 8", "old 9"]);
    expect(sync.hasOlder("s_1")).toBe(false);
    await sync.loadOlder("s_1");
    expect(asked.length).toBe(0);
  });

  test("an item that isn't loaded yet doesn't turn up at the end", async () => {
    const { sync, load, open, next, texts } = start();
    await load(10);
    await open("s_1", old(10, true, 8));
    sync.take(ended(11, 2));
    expect(texts()).toEqual(["old 8"]);
    const done = sync.loadOlder("s_1");
    sync.take(ended(12, 2));
    sync.take(ended(13, 3));
    sync.take(ended(14, 8));
    await next("s_1 before 8").answer(old(12, false, 2, 3));
    await done;
    expect(texts()).toEqual(["old 2", "new 3", "new 8"]);
  });

  test("what its page already contains doesn't count twice", async () => {
    const { sync, load, open, next, texts } = start();
    await load(10);
    await open("s_1", old(10, true, 8));
    const done = sync.loadOlder("s_1");
    await next("s_1 before 8").answer(old(12, false, 2));
    await done;
    const more = (seq: number): DaemonEvent => ({
      ...{ seq, type: "item_delta", sessionId: "s_1", itemId: "i_2", delta: "+", channel: "text" },
    });
    for (const seq of [11, 12, 13]) sync.take(more(seq));
    expect(texts()).toEqual(["old 2+", "old 8"]);
  });

  test("a page that comes after a fresh load is dropped, and one that fails can be tried again", async () => {
    const { sync, load, open, next, texts } = start();
    await load(10);
    await open("s_1", old(10, true, 8));
    const late = sync.loadOlder("s_1");
    const page = next("s_1 before 8");
    await open("s_1", old(20, true, 9));
    await page.answer(old(10, false, 2));
    await late;
    expect([texts(), sync.hasOlder("s_1")]).toEqual([["old 9"], true]);
    const failed = sync.loadOlder("s_1").catch((error: Error) => error.message);
    await next("s_1 before 9").fail();
    expect(await failed).toBe("offline");
    const done = sync.loadOlder("s_1");
    await next("s_1 before 9").answer(old(20, false, 8));
    await done;
    expect(texts()).toEqual(["old 8", "old 9"]);
  });
});

describe("a timeline", () => {
  test("is left alone until it is opened", async () => {
    const { sync, load, open, texts } = start();
    await load(10);
    sync.take(say(11, "a"));
    expect([texts(), sync.state.lastSeq]).toEqual([undefined, 11]);
    await open("s_1", page(11, "a"));
    sync.take(say(12, "b"));
    expect(texts()).toEqual(["a", "b"]);
  });

  test("keeps what happens while it is loading", async () => {
    const { sync, load, next, texts } = start();
    await load(10);
    const done = sync.openSession("s_1");
    await Promise.resolve();
    sync.take(say(11, "a"));
    sync.take(say(12, "b"));
    await next("s_1").answer(page(11, "a from the page"));
    await done;
    expect(texts()).toEqual(["a from the page", "b"]);
    // The page can also be ahead of the events.
    const again = sync.openSession("s_1");
    await Promise.resolve();
    await next("s_1").answer(page(20, "x"));
    await again;
    sync.take(say(19, "x"));
    sync.take(say(21, "y"));
    expect(texts()).toEqual(["x", "y"]);
  });

  test("is loaded again with everything else, but not if its session is gone", async () => {
    const { sync, load, open, next, texts, asked } = start();
    await load(10, "s_1", "s_2");
    await open("s_1", page(10, "a"));
    await open("s_2", page(10, "b"));
    sync.take(resync);
    await next("inbox").answer(inbox(20, "s_1"));
    sync.take(say(22, "later"));
    await next("s_1").answer(page(21, "fresh"));
    expect([texts("s_1"), texts("s_2"), asked.length]).toEqual([["fresh", "later"], undefined, 0]);
  });

  test("is fetched again if everything was loaded meanwhile", async () => {
    const { sync, load, next, texts } = start();
    await load(10);
    const done = sync.openSession("s_1");
    await Promise.resolve();
    sync.take(resync);
    const old = next("s_1");
    await next("inbox").answer(inbox(30, "s_1"));
    await old.answer(page(10, "old"));
    expect(texts()).toBeUndefined();
    await next("s_1").answer(page(30, "new"));
    await done;
    expect(texts()).toEqual(["new"]);
  });

  test("regression: opened while the line broke twice, it waits for the load that counts", async () => {
    const { sync, next, asked, texts } = start();
    sync.take(hello());
    sync.take(resync);
    const opened = sync.openSession("s_1");
    sync.lineLost();
    sync.take(hello());
    sync.take(resync);
    await next("inbox").fail();
    // A page from now would miss what the second load already counts as known.
    expect(asked.map(({ what }) => what)).toEqual(["inbox"]);
    sync.take(say(11, "One"));
    await next("inbox").answer(inbox(11, "s_1"));
    await next("s_1").answer(page(11, "One"));
    await opened;
    expect([texts(), sync.state.lastSeq]).toEqual([["One"], 11]);
  });

  test("goes away with its session, also while it is loading", async () => {
    const { sync, load, open, next, texts } = start();
    await load(10);
    await open("s_1", page(10, "a"));
    const done = sync.openSession("s_1");
    await Promise.resolve();
    sync.take({ seq: 11, type: "session_removed", sessionId: "s_1" });
    await next("s_1").answer(page(10, "a"));
    await done;
    expect(texts()).toBeUndefined();
    sync.take({ seq: 12, type: "session_upsert", session: session("s_1") });
    sync.take(say(13, "b"));
    expect(texts()).toBeUndefined();
  });

  test("that can't be loaded says so, and can be tried again", async () => {
    const { sync, load, next, open, texts } = start();
    await load(10);
    const failed = sync.openSession("s_1").catch((error: Error) => error.message);
    await Promise.resolve();
    await next("s_1").fail();
    expect(await failed).toBe("offline");
    await open("s_1", page(10, "a"));
    expect(texts()).toEqual(["a"]);
  });

  test("only the five that were opened last stay", async () => {
    const { sync, load, open } = start();
    const ids = ["s_1", "s_2", "s_3", "s_4", "s_5", "s_6"];
    await load(10, ...ids);
    for (const id of ids.slice(0, 5)) await open(id, page(10));
    await open("s_1", page(10));
    await open("s_6", page(10));
    expect(MAX_OPEN_SESSIONS).toBe(5);
    expect(Object.keys(sync.state.itemsBySession).sort()).toEqual([
      ...["s_1", "s_3", "s_4", "s_5", "s_6"],
    ]);
    sync.take(say(11, "x", "s_2"));
    expect(sync.state.itemsBySession.s_2).toBeUndefined();
  });
});

test("a model that an answer told about changes nothing else, and no chat that isn't there", () => {
  const sync = new Sync({
    loadInbox: async () => inbox(1),
    loadItems: async () => page(1),
    onChange: () => undefined,
  });
  sync.setModel(session("s_9", { model: "a/big" }));
  expect(sync.state.sessions).toEqual({});
  const known = session("s_1", { title: "Mine", thinking: "low" });
  sync.state = { ...sync.state, sessions: { s_1: known } };
  const told = { model: "a/big", modelDisplay: "Big", thinking: "max" };
  sync.setModel(session("s_1", { ...told, title: "Old" }));
  expect(sync.state.sessions.s_1).toEqual({ ...known, ...told });
});

test("a chat that an answer said is deleted goes, and the news about it later changes nothing", () => {
  const sync = new Sync({
    loadInbox: async () => inbox(1),
    loadItems: async () => page(1),
    onChange: () => undefined,
  });
  const sessions = { s_1: session("s_1"), s_2: session("s_2") };
  sync.state = { ...sync.state, lastSeq: 7, sessions };
  sync.removeSession("s_1");
  expect(Object.keys(sync.state.sessions)).toEqual(["s_2"]);
  expect(sync.state.lastSeq).toBe(7);
  sync.take({ seq: 8, type: "session_removed", sessionId: "s_1" });
  expect(Object.keys(sync.state.sessions)).toEqual(["s_2"]);
  expect(sync.state.lastSeq).toBe(8);
});
