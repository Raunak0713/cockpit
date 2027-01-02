import { describe, expect, test } from "bun:test";
import type { DaemonEvent, InboxSnapshot, ServerFrame } from "@cockpit/protocol";
import { fakeClock } from "../../../../packages/daemon/test/helpers/clock.ts";
import { approval, item, session } from "../../../../packages/daemon/test/helpers/samples.ts";
import { createApi } from "../net/api.ts";
import { LOGIN_KEY, type Login, type Vault } from "../net/login.ts";
import type { Line } from "../net/socket.ts";
import { Live, SHOW_EVERY_MS } from "./live.ts";

const agent = { available: true };
const agents = { pi: agent, codex: agent, claude: agent };
const LOGIN: Login = {
  ...{ url: "https://my-mac.example.ts.net", token: "secret", deviceId: "d_phone" },
  ...{ daemonId: "d_1", daemonName: "My Mac" },
};
const HELLO: ServerFrame = {
  ...{ type: "hello", seq: 10, time: 1, agents },
  daemon: { id: "d_1", name: "My Mac", version: "1" },
};
const SNAPSHOT: InboxSnapshot = {
  ...{ daemonId: "d_1", seq: 10, agents, sessions: [session()], approvals: [approval("a_1")] },
};
const closed = (seq: number): DaemonEvent => ({
  ...{ seq, type: "approval_resolved", approvalId: "a_1", sessionId: "s_1" },
  resolution: { decision: "deny", by: "phone", at: 1 },
});
const title = (seq: number, to: string): DaemonEvent => ({
  ...{ seq, type: "session_patch", sessionId: "s_1", patch: { title: to } },
});
const refusal = (code: string, message: string, status: number) =>
  Response.json({ error: { code, message } }, { status });

/** Everything real but the keychain, the network and the time. */
function start(saved: Login | null = LOGIN, broken: Partial<Vault> = {}) {
  const clock = fakeClock();
  const kept = new Map(saved ? [[LOGIN_KEY, JSON.stringify(saved)]] : []);
  const vault: Vault = {
    get: async (key) => kept.get(key) ?? null,
    set: async (key, value) => void kept.set(key, value),
    remove: async (key) => void kept.delete(key),
    ...broken,
  };
  const lines: Array<Line & { sent: string[]; token: string; closed: boolean }> = [];
  const calls: Array<{ path: string; body: unknown }> = [];
  const replies = {
    resolve: async (): Promise<Response> =>
      Response.json({ approval: approval("a_1", { status: "resolved" }) }),
    me: () => Response.json({}),
  };
  const live = new Live({
    vault,
    api: (login) =>
      createApi(login, {
        schedule: clock.schedule,
        fetch: async (url, { body }) => {
          const path = url.slice(login.url.length);
          calls.push({ path, body: body ? JSON.parse(String(body)) : undefined });
          if (path === "/v1/snapshot") return Response.json(SNAPSHOT);
          if (path === "/v1/me") return replies.me();
          if (path.endsWith("/resolve")) return replies.resolve();
          return Response.json({ items: [item("i_1", 5)], hasMore: false, seq: 10 });
        },
      }),
    openLine: ({ token }) => {
      const line = {
        ...{ onmessage: null, onclose: null, sent: [] as string[], token, closed: false },
        send: (text: string) => void line.sent.push(JSON.parse(text).type),
        close: () => {
          line.closed = true;
        },
      };
      lines.push(line);
      return line;
    },
    ...{ schedule: clock.schedule, random: () => 1 },
  });
  const line = () => {
    const last = lines.at(-1);
    if (!last) throw new Error("nobody called");
    return last;
  };
  const say = (...frames: ServerFrame[]) => {
    for (const frame of frames) line().onmessage?.({ data: JSON.stringify(frame) });
  };
  const settle = async () => {
    for (let n = 0; n < 40; n++) await Promise.resolve();
    clock.advance(SHOW_EVERY_MS);
  };
  const load = async () => {
    await live.start();
    say(HELLO, { type: "resync", fromSeq: 10 });
    await settle();
  };
  const now = () => live.store.getState();
  return { clock, kept, lines, line, calls, replies, live, say, settle, load, now };
}

describe("opening the app", () => {
  test("a paired phone connects once and shows what is on the Mac", async () => {
    const { live, lines, line, load, now } = start();
    expect(now()).toMatchObject({ phase: "opening", status: "connecting", hasLoaded: false });
    await load();
    await live.start();
    expect([lines.length, line().token]).toEqual([1, "secret"]);
    expect(now()).toMatchObject({
      ...{ phase: "paired", macName: "My Mac", status: "live", hasLoaded: true },
      app: { lastSeq: 10, sessions: { s_1: { title: "Fruit shop" } } },
    });
  });

  test("a phone that isn't paired, or can't read its login, has to pair", async () => {
    const locked = async () => {
      throw new Error("locked");
    };
    for (const { live, lines, now } of [start(null), start(LOGIN, { get: locked })]) {
      await live.start();
      expect([now().phase, lines.length]).toEqual(["unpaired", 0]);
    }
  });

  test("a pairing that is quicker than the keychain wins", async () => {
    const { live, lines, line } = start();
    const opening = live.start();
    live.connect({ ...LOGIN, token: "new" });
    await opening;
    expect([lines.length, line().token]).toEqual([1, "new"]);
  });

  test("pairing with another Mac leaves nothing of the first one", async () => {
    const { live, lines, load, now, settle } = start();
    await load();
    const late = lines[0]?.onmessage;
    live.connect({ ...LOGIN, token: "new", daemonName: "Other Mac" });
    late?.({ data: JSON.stringify(title(11, "From the first")) });
    await settle();
    expect(lines.map((each) => each.closed)).toEqual([true, false]);
    expect(now()).toMatchObject({ macName: "Other Mac", hasLoaded: false, app: { sessions: {} } });
  });
});

describe("while it is open", () => {
  test("changes in quick succession are shown together", async () => {
    const { live, load, say, clock, now } = start();
    await load();
    let times = 0;
    live.store.subscribe(() => {
      times += 1;
    });
    say(title(11, "One"), title(12, "Two"));
    clock.advance(SHOW_EVERY_MS - 1);
    expect(times).toBe(0);
    clock.advance(1);
    expect([times, now().app.sessions.s_1?.title]).toEqual([1, "Two"]);
  });

  test("a break keeps what is there, and says that it reconnects", async () => {
    const { load, line, lines, clock, now } = start();
    await load();
    line().onclose?.({ code: 1006 });
    expect(now()).toMatchObject({ status: "reconnecting", hasLoaded: true });
    expect(now().app.sessions.s_1).toBeDefined();
    clock.advance(1_000);
    expect(lines.length).toBe(2);
  });

  test("what was still loading when the connection broke doesn't count", async () => {
    const { live, line, say, settle, now } = start();
    await live.start();
    say(HELLO, { type: "resync", fromSeq: 10 });
    line().onclose?.({ code: 1006 });
    await settle();
    expect(now()).toMatchObject({ status: "reconnecting", hasLoaded: false });
    expect(now().app.sessions).toEqual({});
  });

  test("the Mac learns whether the app is in front, and a refresh asks at once", async () => {
    const { live, load, line } = start();
    live.setInFront(false);
    await load();
    const before = line().sent.length;
    live.setInFront(true);
    live.refresh();
    expect(line().sent.slice(before)).toEqual(["presence", "ping", "ping"]);
  });

  test("a removed phone forgets its login and everything it showed", async () => {
    const { load, line, kept, now, settle, clock } = start();
    await load();
    line().onclose?.({ code: 4001 });
    await settle();
    expect(now()).toMatchObject({ phase: "unpaired", macName: "", hasLoaded: false });
    expect([now().app.sessions, kept.size, clock.waiting()]).toEqual([{}, 0, 0]);
  });
});

describe("an answer", () => {
  const ONCE = { decision: "allow_once" } as const;

  test("is sent once, and the request stays until the Mac confirms", async () => {
    const { live, load, calls, say, settle, now } = start();
    await load();
    calls.length = 0;
    const sent = live.answer("a_1", ONCE);
    await live.answer("a_1", { decision: "deny" });
    expect(now().answers).toEqual({ a_1: { isSending: true } });
    await sent;
    expect(calls).toEqual([{ path: "/v1/approvals/a_1/resolve", body: ONCE }]);
    expect(now().app.approvals.a_1?.status).toBe("pending");
    expect(now().answers.a_1?.isSending).toBe(true);
    say(closed(11));
    await settle();
    expect(now().app.approvals.a_1?.status).not.toBe("pending");
    expect(now().answers).toEqual({});
    await live.answer("a_1", ONCE);
    expect(calls.length).toBe(1);
  });

  test("that fails says why, and can be given again", async () => {
    const { live, load, replies, now } = start();
    await load();
    replies.resolve = async () => refusal("agent_unavailable", "The agent is gone.", 503);
    await live.answer("a_1", ONCE);
    expect(now().answers).toEqual({ a_1: { isSending: false, problem: "The agent is gone." } });
    replies.resolve = async () => {
      throw new Error("no network");
    };
    await live.answer("a_1", ONCE);
    expect(now().answers.a_1?.problem).toBe("Can't reach your Mac.");
    replies.resolve = async () => Response.json({ approval: "yes" });
    await live.answer("a_1", ONCE);
    expect(now().answers.a_1?.problem).toBe("Your Mac sent something unexpected.");
  });

  test("that failed still says why when something else happens", async () => {
    const { live, load, replies, say, settle, now } = start();
    await load();
    replies.resolve = async () => refusal("agent_unavailable", "The agent is gone.", 503);
    await live.answer("a_1", ONCE);
    say(title(11, "New"));
    await settle();
    expect(now().app.sessions.s_1?.title).toBe("New");
    expect(now().answers.a_1?.problem).toBe("The agent is gone.");
  });

  test("that fails after the request was closed leaves no trace", async () => {
    const { live, load, replies, say, settle, now } = start();
    await load();
    let fail = (_: Response): void => undefined;
    replies.resolve = () =>
      new Promise((resolve) => {
        fail = resolve;
      });
    const sent = live.answer("a_1", ONCE);
    say(closed(11));
    await settle();
    fail(refusal("conflict", "Already answered.", 409));
    await sent;
    expect(now().answers).toEqual({});
  });

  test("is not sent for an unknown request, or without a Mac", async () => {
    const { live, load, calls } = start();
    await live.answer("a_1", ONCE);
    await load();
    calls.length = 0;
    await live.answer("a_9", ONCE);
    expect(calls).toEqual([]);
  });
});
