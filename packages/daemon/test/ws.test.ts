import { afterAll, describe, expect, test } from "bun:test";
import { connect as connectTcp } from "node:net";
import { type DaemonEvent, isServerFrame, type ServerFrame } from "@cockpit/protocol";
import { FakeAdapter } from "../src/adapters/fake.ts";
import { addDevice } from "../src/auth.ts";
import type { Hub } from "../src/hub.ts";
import { type RunningServer, startServer } from "../src/server.ts";
import {
  type Connection,
  HEARTBEAT_MS,
  MAX_BEHIND_BYTES,
  MAX_FRAME_BYTES,
  MAX_REPLAY_BYTES,
  Sockets,
} from "../src/ws.ts";
import { fakeClock } from "./helpers/clock.ts";
import { type Core, type CoreOptions, startCore } from "./helpers/core.ts";
import { Phone, view } from "./helpers/phone.ts";
import { item, session, tempFolders } from "./helpers/samples.ts";

const folders = tempFolders();
const running: Array<{ core: Core; server: RunningServer }> = [];
afterAll(async () => {
  for (const { core, server } of running) {
    await server.stop();
    await core.stop();
  }
  folders.clean();
});

function start(options: CoreOptions = {}) {
  const core = startCore(folders.make(), [new FakeAdapter({ stepMs: 0 })], options);
  const server = startServer({
    ...core,
    ...{ port: 0, hosts: ["127.0.0.1"], allowPlainHttp: false, name: "Test Mac", version: "1" },
  });
  running.push({ core, server });
  const base = `http://127.0.0.1:${server.port}`;
  const pair = () => {
    const device = addDevice(core.store, "My iPhone", 1);
    return { ...device, phone: new Phone(base, device.token) };
  };
  return { ...core, server, base, pair };
}

const UPGRADE = {
  Connection: "Upgrade",
  Upgrade: "websocket",
  "Sec-WebSocket-Version": "13",
  "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==",
};

/** A connection that only does what a test tells it to. Resolves once the daemon has answered. */
async function rawSocket(port: number, token: string) {
  const tcp = connectTcp(port, "127.0.0.1");
  const headers = { Host: "127.0.0.1", Authorization: `Bearer ${token}`, ...UPGRADE };
  const lines = Object.entries(headers).map(([name, value]) => `${name}: ${value}`);
  const answered = new Promise<void>((resolve) => tcp.once("data", () => resolve()));
  tcp.write(["GET /v1/ws HTTP/1.1", ...lines, "", ""].join("\r\n"));
  await answered;
  return tcp;
}

/** What the phone should show, straight from the hub. */
function truth(hub: Hub, ids: string[]) {
  const { sessions, approvals } = hub.inboxSnapshot();
  return view({
    sessions: Object.fromEntries(sessions.map((s) => [s.id, s])),
    approvals: Object.fromEntries(approvals.map((a) => [a.id, a])),
    itemsBySession: Object.fromEntries(ids.map((id) => [id, hub.itemsPage(id, null, 200).items])),
  });
}

describe("who gets a connection", () => {
  test("nobody without a good token, from a wrong address or from a web page", async () => {
    const { base, pair } = start();
    const Authorization = `Bearer ${pair().token}`;
    const status = async (headers: Record<string, string>) =>
      (await fetch(`${base}/v1/ws`, { headers: { ...UPGRADE, ...headers } })).status;
    expect(await status({})).toBe(401);
    expect(await status({ Authorization: "Bearer a.b" })).toBe(401);
    expect(await status({ Authorization, Host: "evil.example" })).toBe(403);
    expect(await status({ Authorization, Origin: "https://evil.example" })).toBe(403);
  });

  test("a request that is no WebSocket is refused", async () => {
    const { base, pair } = start();
    const headers = { Authorization: `Bearer ${pair().token}` };
    const plain = await fetch(`${base}/v1/ws`, { headers });
    expect(plain.status).toBe(400);
    expect(await plain.json()).toMatchObject({
      error: { code: "bad_request", message: "This address is only for live updates." },
    });
    expect((await fetch(`${base}/v1/ws`, { method: "POST", headers })).status).toBe(404);
  });
});

describe("a connected phone", () => {
  test("is greeted, and hears nothing else until it says where it left off", async () => {
    const { hub, store, pair, create } = start();
    const { phone } = pair();
    await phone.dial();
    await create("say hi");
    phone.say({ type: "ping" });
    phone.say({ type: "resume", lastSeq: hub.currentSeq });
    await phone.caughtUp();
    expect(phone.frames.map((frame) => frame.type)).toEqual(["hello", "heartbeat"]);
    expect(phone.frames[0]).toMatchObject({
      ...{ type: "hello", seq: 0, agents: { pi: { available: false } } },
      daemon: { id: store.daemonId, name: "Test Mac", version: "1" },
    });
  });

  test("follows a run, and an answer from one phone reaches the other", async () => {
    const { hub, approvals, pair, create, pending, settled } = start();
    const [one, two] = [pair(), pair()];
    const { id } = await create();
    await Promise.all([one.phone.connect(), two.phone.connect()]);
    await Promise.all([one.phone.openSession(id), two.phone.openSession(id)]);
    const other = await create("run");
    const [question] = await pending(other.id);
    const shown = () => two.phone.state.approvals[question?.id ?? ""]?.status;
    await two.phone.until(() => shown() === "pending");
    await approvals.resolve(question?.id ?? "", { decision: "allow_once" }, one.id);
    await settled(other.id);
    for (const { phone } of [one, two]) {
      await phone.caughtUp();
      expect(view(phone.state)).toEqual(truth(hub, [id]));
      expect(phone.state.lastSeq).toBe(hub.currentSeq);
    }
    expect(shown()).toBe("resolved");
  });

  test("gets what it missed, in order and once", async () => {
    const { hub, pair, create, settled } = start();
    const { phone } = pair();
    await phone.connect();
    phone.drop();
    const from = phone.state.lastSeq;
    const { id } = await create("say one two three");
    await settled(id);
    const before = phone.frames.length;
    await phone.connect();
    const seqs = phone.frames.slice(before).flatMap((frame) => ("seq" in frame ? [frame.seq] : []));
    const missed = Array.from({ length: hub.currentSeq - from }, (_, i) => from + i + 1);
    expect(seqs).toEqual([hub.currentSeq, ...missed, hub.currentSeq]);
    expect(phone.reloads).toBe(0);
  });

  test("loads everything again when too much is gone", async () => {
    const { hub, pair, create, settled } = start({ ringSize: 5 });
    const { phone } = pair();
    const { id } = await create("say one two three");
    await settled(id);
    await phone.connect();
    expect(phone.frames[1]).toEqual({
      ...{ type: "resync", reason: "too far behind" },
      fromSeq: hub.currentSeq,
    });
    expect(phone.reloads).toBe(1);
    expect(view(phone.state)).toEqual(truth(hub, []));
  });

  test("may send nonsense, and nothing breaks", async () => {
    const { pair, warnings } = start();
    const { phone } = pair();
    await phone.connect();
    const bad = ["", "{", "null", "[]", '{"type":"dance"}', '{"type":"resume","lastSeq":-1}'];
    for (const text of bad) phone.raw(text);
    phone.raw(new Uint8Array([1, 2, 3]));
    await phone.caughtUp();
    expect(warnings()).toEqual(Array(bad.length + 1).fill("skipped a frame from a phone"));
    const closed = phone.closed();
    phone.raw("x".repeat(MAX_FRAME_BYTES + 1));
    await closed;
    expect(MAX_FRAME_BYTES).toBe(16_384);
  });

  test("marks the session on its screen as read, until it goes away", async () => {
    const { hub, pair, create, send, settled, until } = start();
    const { phone } = pair();
    const { id } = await create("say hi");
    await settled(id);
    const unread = () => hub.getSession(id)?.unread;
    expect(unread()).toBe(true);
    await phone.connect();
    phone.say({ type: "presence", foreground: true, sessionId: id });
    await until(() => !unread());
    await send(id, "say more");
    await settled(id);
    expect(unread()).toBe(false);
    phone.say({ type: "presence", foreground: false, sessionId: id });
    await phone.caughtUp();
    await send(id, "say more");
    await until(unread);
  });
});

describe("goodbyes", () => {
  test("a removed phone is cut off at once, and can't come back", async () => {
    const { server, pair } = start();
    const [gone, other] = [pair(), pair()];
    await Promise.all([gone.phone.connect(), other.phone.connect()]);
    const closed = gone.phone.closed();
    expect(server.removeDevice(gone.id)).toBe(true);
    expect(await closed).toBe(4001);
    expect(gone.phone.connect()).rejects.toThrow();
    await other.phone.caughtUp();
    expect(server.removeDevice(gone.id)).toBe(false);
  });

  test("when the daemon stops, phones are told", async () => {
    const { server, pair } = start();
    const tcp = await rawSocket(server.port, pair().token);
    const last: Buffer[] = [];
    tcp.on("data", (chunk) => void last.push(Buffer.from(chunk)));
    const ended = new Promise<void>((resolve) => tcp.once("close", () => resolve()));
    await server.stop();
    await ended;
    // Read from the wire, because Bun's own client reports this code as 1000.
    const frame = Buffer.concat(last);
    const reason = "Cockpit is stopping";
    expect(frame.subarray(-reason.length - 4)).toEqual(
      Buffer.concat([Buffer.from([0x88, reason.length + 2, 0x03, 0xe9]), Buffer.from(reason)]),
    );
    expect(pair().phone.connect()).rejects.toThrow();
  });

  test("a phone that reads nothing is dropped, and the others go on", async () => {
    const { server, hub, pair, warnings } = start();
    const { phone } = pair();
    await phone.connect();
    const tcp = await rawSocket(server.port, pair().token);
    tcp.pause();
    // {"type":"resume","lastSeq":0}, masked with zeros.
    const text = Buffer.from(JSON.stringify({ type: "resume", lastSeq: hub.currentSeq }));
    tcp.write(Buffer.concat([Buffer.from([0x81, 0x80 | text.length, 0, 0, 0, 0]), text]));
    hub.emit({ type: "session_upsert", session: session() });
    const title = "x".repeat(50_000);
    for (let i = 0; i < 1_000 && warnings().length === 0; i++) {
      hub.emit({ type: "session_patch", sessionId: "s_1", patch: { title: `${i}${title}` } });
      await phone.caughtUp();
    }
    expect(warnings()).toEqual(["a phone is too slow"]);
    expect(phone.state.sessions.s_1?.title).toBe(hub.getSession("s_1")?.title);
    tcp.destroy();
  });
});

/** Repeatable, so that a round that fails can be run again. */
function dice(seed: number) {
  let state = seed;
  return (sides: number) => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return Math.floor((state / 2_147_483_648) * sides);
  };
}

test("a burst of 500 events with random disconnects ends in the same state, 20 times", async () => {
  let reloads = 0;
  let replays = 0;
  for (let round = 1; round <= 20; round++) {
    const roll = dice(round);
    const { hub, pair } = start({ ringSize: round % 2 === 0 ? 5_000 : 10 });
    const ids = ["s_1", "s_2"];
    for (const id of ids) hub.emit({ type: "session_upsert", session: session(id) });
    const phones = [pair().phone, pair().phone];
    for (const phone of phones) {
      await phone.connect();
      for (const id of ids) await phone.openSession(id);
    }
    const online = phones.map(() => Promise.resolve());
    for (let i = 0; i < 500; i++) {
      const sessionId = ids[roll(2)] ?? "";
      const itemId = `${sessionId}_i${roll(5)}`;
      const { seq: _seq, ...body } = item(itemId, 0, { sessionId, text: `${i}` });
      const what = roll(6);
      if (what === 0) hub.emit({ type: "item_start", item: { ...body, status: "streaming" } });
      else if (what === 1) hub.emit({ type: "item_end", sessionId, itemId, item: body });
      else if (what === 2) {
        hub.emit({ type: "session_patch", sessionId, patch: { lastLine: `${i}` } });
      } else {
        const delta = `${i},`;
        hub.emit({ type: "item_delta", sessionId, itemId, delta, channel: "text" });
      }
      if (roll(10) === 0) await Bun.sleep(0);
      for (const [n, phone] of phones.entries()) {
        if (roll(25) !== 0) continue;
        await online[n];
        phone.drop();
        // The other phone and the events go on meanwhile.
        if (roll(2) === 0) online[n] = phone.connect();
      }
    }
    hub.close();
    await Promise.all(online);
    for (const phone of phones) {
      phone.drop();
      await phone.connect();
      expect(phone.state.lastSeq).toBe(hub.currentSeq);
      expect(view(phone.state)).toEqual(truth(hub, ids));
      reloads += phone.reloads;
      replays += phone.frames.filter((frame) => frame.type === "hello").length - phone.reloads;
    }
  }
  // Make sure that both ways of catching up were really used.
  expect(reloads).toBeGreaterThan(20);
  expect(replays).toBeGreaterThan(20);
}, 30_000);

describe("one connection, without a network", () => {
  function setup() {
    const clock = fakeClock();
    const core = startCore(folders.make(), []);
    const daemon = { id: "d_1", name: "Test Mac", version: "1" };
    const { hub, log } = core;
    const sockets = new Sockets({ hub, log, daemon, schedule: clock.schedule, now: clock.now });
    const connect = (id = "c_1") => {
      const sent: ServerFrame[] = [];
      const closed: number[] = [];
      const data: Connection = { id, deviceId: `d_${id}`, live: false };
      const socket = {
        ...{ data, buffered: 0 },
        send: (text: string) => {
          const frame: unknown = JSON.parse(text);
          if (!isServerFrame(frame)) throw new Error("not a frame");
          return sent.push(frame);
        },
        close: (code?: number) => void closed.push(code ?? 0),
        getBufferedAmount: () => socket.buffered,
      };
      sockets.opened(socket);
      const say = (frame: unknown) => sockets.received(socket, JSON.stringify(frame));
      const types = () => sent.map((frame) => frame.type);
      return { socket, sent, closed, say, types };
    };
    hub.emit({ type: "session_upsert", session: session() });
    const title = (text: string) =>
      hub.emit({ type: "session_patch", sessionId: "s_1", patch: { title: text } });
    return { ...core, clock, sockets, connect, title };
  }

  test("a heartbeat every 15 seconds tells the newest seq, and uses none up", () => {
    const { hub, clock, connect, sockets } = setup();
    const { say, sent, types } = connect();
    clock.advance(HEARTBEAT_MS);
    expect(types()).toEqual(["hello"]);
    say({ type: "resume", lastSeq: hub.currentSeq });
    clock.advance(HEARTBEAT_MS - 1);
    expect(types()).toEqual(["hello"]);
    clock.advance(1);
    clock.advance(HEARTBEAT_MS);
    const { currentSeq: seq } = hub;
    expect(sent.slice(1)).toEqual([
      { type: "heartbeat", seq, at: 2 * HEARTBEAT_MS },
      { type: "heartbeat", seq, at: 3 * HEARTBEAT_MS },
    ]);
    expect(HEARTBEAT_MS).toBe(15_000);
    sockets.stop();
    expect(clock.waiting()).toBe(0);
  });

  test("more than 1 MB behind is too far", () => {
    const { connect, title, sockets } = setup();
    const { socket, say, types, closed } = connect();
    say({ type: "resume", lastSeq: 1 });
    socket.buffered = MAX_BEHIND_BYTES;
    title("one");
    expect(closed).toEqual([]);
    socket.buffered++;
    title("two");
    expect(closed).toEqual([1013]);
    title("three");
    say({ type: "ping" });
    expect(types()).toEqual(["hello", "session_patch", "session_patch"]);
    expect(sockets.size).toBe(0);
    expect(MAX_BEHIND_BYTES).toBe(1_048_576);
  });

  test("a long replay becomes a resync, and live events follow it", () => {
    const { hub, connect, title } = setup();
    const big = "x".repeat(MAX_REPLAY_BYTES / 2);
    title(big);
    title("small");
    const first = connect();
    first.say({ type: "resume", lastSeq: 1 });
    expect(first.types()).toEqual(["hello", "session_patch", "session_patch"]);
    title(big);
    const second = connect("c_2");
    second.say({ type: "resume", lastSeq: 1 });
    expect(second.sent[1]).toEqual({
      ...{ type: "resync", reason: "too much to replay" },
      fromSeq: hub.currentSeq,
    });
    title("after");
    expect((second.sent[2] as DaemonEvent).seq).toBe(hub.currentSeq);
  });

  test("asking twice does not double what comes next", () => {
    const { hub, connect, title } = setup();
    const { say, types } = connect();
    say({ type: "resume", lastSeq: hub.currentSeq });
    say({ type: "resume", lastSeq: hub.currentSeq });
    title("once");
    expect(types()).toEqual(["hello", "session_patch"]);
  });

  test("a closed connection counts as not present", () => {
    const { hub, sockets, connect } = setup();
    const { socket, say } = connect();
    say({ type: "presence", foreground: true, sessionId: "s_1" });
    const { seq: _seq, ...news } = item("i_1", 0);
    hub.emit({ type: "item_start", item: news });
    expect(hub.getSession("s_1")?.unread).toBe(false);
    sockets.handler.close?.(socket as never, 1006, "");
    say({ type: "presence", foreground: true, sessionId: "s_1" });
    hub.emit({ type: "item_start", item: { ...news, id: "i_2" } });
    expect(hub.getSession("s_1")?.unread).toBe(true);
  });

  test("somebody is watching while at least one phone has the app open", () => {
    const { hub, sockets, connect } = setup();
    const [one, two] = [connect("c_1"), connect("c_2")];
    expect(hub.isWatched).toBe(false);
    one.say({ type: "presence", foreground: true });
    two.say({ type: "presence", foreground: true, sessionId: "s_1" });
    one.say({ type: "presence", foreground: false });
    expect(hub.isWatched).toBe(true);
    sockets.handler.close?.(two.socket as never, 1006, "");
    expect(hub.isWatched).toBe(false);
  });
});
