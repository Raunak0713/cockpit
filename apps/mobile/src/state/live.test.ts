import { describe, expect, test } from "bun:test";
import type { DaemonEvent, InboxSnapshot, ServerFrame } from "@cockpit/protocol";
import { fakeClock } from "../../../../packages/daemon/test/helpers/clock.ts";
import { approval, item, session } from "../../../../packages/daemon/test/helpers/samples.ts";
import { createApi } from "../net/api.ts";
import { LOGIN_KEY, type Login, type Vault } from "../net/login.ts";
import type { Line } from "../net/socket.ts";
import {
  Live,
  type LiveOptions,
  type NewChat,
  PAGE_ITEMS,
  RESEND_MS,
  SHOW_EVERY_MS,
} from "./live.ts";
import type { PersonResult } from "./person.ts";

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
const closed = (seq: number, approvalId = "a_1"): DaemonEvent => ({
  ...{ seq, type: "approval_resolved", approvalId, sessionId: "s_1" },
  resolution: { decision: "deny", by: "phone", at: 1 },
});
const title = (seq: number, to: string): DaemonEvent => ({
  ...{ seq, type: "session_patch", sessionId: "s_1", patch: { title: to } },
});
const SETTINGS = { isOn: false, server: "https://ntfy.example", topic: "cockpit-1" };
const RULE = { id: "r_1", agent: "pi", cwd: "/work/fruit", command: "bun test", createdAt: 1 };
const FOLDER = { path: "/work/fruit", name: "fruit" };
const MODEL = { id: "hub/free", name: "Free", provider: "hub", isFree: true, levels: ["low"] };
const refusal = (code: string, message: string, status: number) =>
  Response.json({ error: { code, message } }, { status });

/** Everything real but the keychain, the network and the time. */
function start(
  saved: Login | null = LOGIN,
  broken: Partial<Vault> = {},
  extra: Pick<LiveOptions, "appLink"> = {},
) {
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
    approval: async (): Promise<Response> => Response.json({ approval: approval("a_1") }),
    me: () => Response.json({}),
    messages: async (): Promise<Response> => Response.json({ status: "sent" }),
    stop: async (): Promise<Response> => Response.json({ clearedQueue: [] }),
    model: async (): Promise<Response> => Response.json({ session: session() }),
    mode: async (): Promise<Response> => Response.json({ session: session() }),
    rules: async (): Promise<Response> => Response.json({ rules: [RULE] }),
    notify: async (): Promise<Response> => Response.json(SETTINGS),
    tryOut: async (): Promise<Response> => new Response(null, { status: 204 }),
    unrule: async (): Promise<Response> => new Response(null, { status: 204 }),
    remove: async (): Promise<Response> => new Response(null, { status: 204 }),
    folders: async (): Promise<Response> => Response.json({ folders: [FOLDER] }),
    models: async (): Promise<Response> => Response.json({ models: [MODEL] }),
    sessions: async (): Promise<Response> => Response.json({ session: session("s_new") }),
    items: async (path: string): Promise<Response> => {
      const isOlder = path.includes("before=");
      const items = [isOlder ? item("i_1", 1) : item("i_5", 5)];
      return Response.json({ items, hasMore: !isOlder, seq: 10 });
    },
  };
  let ids = 0;
  const asked: string[] = [];
  const person = { says: async (): Promise<PersonResult> => ({ success: true }) };
  const live = new Live({
    vault,
    askPerson: (question) => {
      asked.push(question);
      return person.says();
    },
    newId: () => {
      ids += 1;
      return `cm_${ids}`;
    },
    api: (login) =>
      createApi(login, {
        schedule: clock.schedule,
        fetch: async (url, { body, method }) => {
          const path = url.slice(login.url.length);
          calls.push({ path, body: body ? JSON.parse(String(body)) : undefined });
          if (path === "/v1/snapshot") return Response.json(SNAPSHOT);
          if (path === "/v1/me") return replies.me();
          if (method === "DELETE" && path.startsWith("/v1/sessions/")) return replies.remove();
          if (path.endsWith("/model")) return replies.model();
          if (path.endsWith("/mode")) return replies.mode();
          if (path === "/v1/settings/notifications") return replies.notify();
          if (path === "/v1/settings/notifications/test") return replies.tryOut();
          if (path === "/v1/rules") return replies.rules();
          if (path.startsWith("/v1/rules/")) return replies.unrule();
          if (path === "/v1/folders") return replies.folders();
          if (path === "/v1/agents/pi/models") return replies.models();
          if (path === "/v1/sessions") return replies.sessions();
          if (path.endsWith("/messages")) return replies.messages();
          if (path.endsWith("/stop")) return replies.stop();
          if (path === "/v1/approvals/a_1") return replies.approval();
          if (path.endsWith("/resolve")) return replies.resolve();
          return replies.items(path);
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
    ...{ schedule: clock.schedule, random: () => 1, ...extra },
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
  return { asked, person, clock, kept, lines, line, calls, replies, live, say, settle, load, now };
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

  test("starting twice reads the login only once", async () => {
    let reads = 0;
    const get = async () => {
      reads += 1;
      return JSON.stringify(LOGIN);
    };
    const { live, lines } = start(LOGIN, { get });
    await Promise.all([live.start(), live.start()]);
    expect([reads, lines.length]).toEqual([1, 1]);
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

describe("reading a session", () => {
  const PATH = "/v1/sessions/s_1/items?limit=100";

  test("loads its newest items, follows it, and loads older ones when asked", async () => {
    const { live, load, now, settle, say, calls, line } = start();
    await load();
    calls.length = 0;
    live.read("s_1");
    live.read("s_1");
    expect(now().reading).toEqual({
      ...{ sessionId: "s_1", state: "loading", hasOlder: false, isLoadingOlder: false },
    });
    expect(line().sent.at(-1)).toBe("presence");
    await settle();
    expect(now().reading).toMatchObject({ state: "ready", hasOlder: true });
    say({ seq: 11, type: "item_end", sessionId: "s_1", itemId: "i_9", item: item("i_9", 11) });
    await settle();
    const ids = () => now().app.itemsBySession.s_1?.map(({ id }) => id);
    expect(ids()).toEqual(["i_5", "i_9"]);
    void live.readOlder();
    await live.readOlder();
    expect(now().reading?.isLoadingOlder).toBe(true);
    await settle();
    expect(now().reading).toMatchObject({ hasOlder: false, isLoadingOlder: false });
    expect(ids()).toEqual(["i_1", "i_5", "i_9"]);
    await live.readOlder();
    expect(calls.map(({ path }) => path)).toEqual([PATH, `${PATH}&before=5`]);
    expect(PAGE_ITEMS).toBe(100);
  });

  test("waits until the inbox is there", async () => {
    const { live, load, now, settle } = start();
    live.read("s_1");
    expect(now().reading).toBeNull();
    await load();
    await settle();
    expect(now().reading?.state).toBe("ready");
  });

  test("what comes after the person left is not shown", async () => {
    const { live, load, now, settle } = start();
    await load();
    live.read("s_1");
    live.read(null);
    await settle();
    expect(now().reading).toBeNull();
    live.read("s_9");
    await settle();
    expect(now().reading).toBeNull();
  });

  test("a failed load says so, and is tried again by hand or once the Mac is back", async () => {
    const { live, load, now, settle, replies, line, clock, say } = start();
    await load();
    const works = replies.items;
    const broken = async () => refusal("internal", "Broken.", 500);
    replies.items = broken;
    live.read("s_1");
    await settle();
    expect(now().reading?.state).toBe("failed");
    await settle();
    expect(now().reading?.state).toBe("failed");
    replies.items = works;
    live.tryAgain();
    await settle();
    expect(now().reading?.state).toBe("ready");
    live.tryAgain();
    expect(now().reading?.state).toBe("ready");

    live.read(null);
    replies.items = broken;
    live.read("s_1");
    await settle();
    line().onclose?.({ code: 1006 });
    replies.items = works;
    clock.advance(1_000);
    say(HELLO);
    await settle();
    expect(now().reading?.state).toBe("ready");
  });

  test("older items that don't come can be asked for again", async () => {
    const { live, load, now, settle, replies } = start();
    await load();
    live.read("s_1");
    await settle();
    const works = replies.items;
    replies.items = async () => refusal("internal", "Broken.", 500);
    await live.readOlder();
    expect(now().reading).toMatchObject({ hasOlder: true, isLoadingOlder: false });
    replies.items = works;
    await live.readOlder();
    expect(now().reading?.hasOlder).toBe(false);
  });
});

describe("a message", () => {
  const SENT = { status: "sent" };
  const sentTo = (calls: Array<{ path: string; body: unknown }>) =>
    calls.filter(({ path }) => path.endsWith("/messages")).map(({ body }) => body);
  const shown = (seq: number, clientMsgId: string): DaemonEvent => ({
    ...{ seq, type: "item_start" },
    item: item(`i_${seq}`, seq, { kind: "user_message", clientMsgId }),
  });
  const open = async () => {
    const all = start();
    await all.load();
    all.live.read("s_1");
    await all.settle();
    all.calls.length = 0;
    const states = () => all.now().outbox.map(({ text, state }) => `${text} ${state}`);
    return { ...all, states };
  };

  test("is shown at once, and leaves the outbox when the timeline has it", async () => {
    const { live, calls, settle, say, states, now } = await open();
    live.send("s_1", "Hi", "steer");
    live.send("s_1", "  ", "auto");
    expect(states()).toEqual(["Hi sending"]);
    await settle();
    expect(states()).toEqual(["Hi sent"]);
    expect(sentTo(calls)).toEqual([{ clientMsgId: "cm_1", text: "Hi", disposition: "steer" }]);
    say(shown(11, "cm_1"));
    await settle();
    expect(now().outbox).toEqual([]);
  });

  test("messages arrive in the order they were written", async () => {
    const { live, calls, settle, states, replies } = await open();
    let answer = (_: Response): void => undefined;
    replies.messages = () =>
      new Promise((resolve) => {
        answer = resolve;
      });
    live.send("s_1", "One", "auto");
    live.send("s_1", "Two", "auto");
    await settle();
    expect(sentTo(calls).length).toBe(1);
    answer(Response.json(SENT));
    await settle();
    expect(sentTo(calls)).toMatchObject([{ text: "One" }, { text: "Two" }]);
    expect(states()).toEqual(["One sent", "Two sending"]);
  });

  test("written without a network, it is sent with the same ID once the Mac is back", async () => {
    const { live, calls, settle, states, replies, line, say, clock } = await open();
    const works = replies.messages;
    replies.messages = async () => {
      throw new Error("no network");
    };
    live.send("s_1", "One", "auto");
    live.send("s_1", "Two", "auto");
    await settle();
    expect(states()).toEqual(["One waiting", "Two waiting"]);
    line().onclose?.({ code: 1006 });
    replies.messages = works;
    calls.length = 0;
    clock.advance(1_000);
    expect(sentTo(calls)).toEqual([]);
    say(HELLO);
    await settle();
    expect(sentTo(calls)).toMatchObject([{ clientMsgId: "cm_1" }, { clientMsgId: "cm_2" }]);
    expect(states()).toEqual(["One sent", "Two sent"]);
  });

  test("is sent again by itself if only the request failed", async () => {
    const { live, settle, states, replies, clock, say } = await open();
    const works = replies.messages;
    replies.messages = async () => {
      throw new Error("no network");
    };
    live.send("s_1", "Hi", "auto");
    await settle();
    say({ type: "heartbeat", seq: 10, at: 1 });
    replies.messages = works;
    clock.advance(RESEND_MS - 2 * SHOW_EVERY_MS);
    expect(states()).toEqual(["Hi waiting"]);
    clock.advance(2 * SHOW_EVERY_MS);
    await settle();
    expect(states()).toEqual(["Hi sent"]);
    expect(RESEND_MS).toBe(5_000);
  });

  test("that failed or may have arrived is sent again only by hand, as a new one", async () => {
    const { live, calls, settle, states, replies, now } = await open();
    const works = replies.messages;
    replies.messages = async () => refusal("agent_unavailable", "No agent.", 503);
    live.send("s_1", "A", "auto");
    replies.messages = async () => refusal("agent_unavailable", "No agent.", 503);
    await settle();
    expect(now().outbox[0]).toMatchObject({ state: "failed", problem: "No agent." });
    replies.messages = async () => Response.json({ status: "maybe_sent" });
    live.send("s_1", "B", "auto");
    await settle();
    expect(states()).toEqual(["A failed", "B unsure"]);
    replies.messages = works;
    calls.length = 0;
    for (const id of ["cm_1", "cm_2", "cm_2"]) live.sendAgain(id);
    await settle();
    expect(sentTo(calls)).toMatchObject([{ clientMsgId: "cm_3" }, { clientMsgId: "cm_4" }]);
    live.sendAgain("cm_3");
    live.discard("cm_4");
    expect(states()).toEqual(["A sent"]);
  });
});

describe("a stop", () => {
  const runs = (seq: number, status: "running" | "needs_you" | "idle"): DaemonEvent => ({
    ...{ seq, type: "session_status", sessionId: "s_1", status },
  });

  test("shows that it is on its way, and gives back what was queued", async () => {
    const { live, load, say, settle, now, calls, replies } = start();
    await load();
    say(runs(11, "running"));
    await settle();
    live.send("s_1", "Later", "follow_up");
    await settle();
    replies.stop = async () => Response.json({ clearedQueue: ["Later"] });
    const done = live.stop("s_1");
    await live.stop("s_1");
    expect(now().stops).toEqual({ s_1: { isSending: true } });
    await done;
    expect(calls.filter(({ path }) => path === "/v1/sessions/s_1/stop").length).toBe(1);
    expect(now().stops).toEqual({});
    expect(now().outbox).toMatchObject([{ text: "Later", state: "failed" }]);
    await live.stop("s_9");
    expect(now().stops).toEqual({});
  });

  test("that fails says why until the run ends", async () => {
    const { live, load, say, settle, now, replies } = start();
    await load();
    say(runs(11, "running"));
    await settle();
    replies.stop = async () => refusal("internal", "Broken.", 500);
    await live.stop("s_1");
    expect(now().stops).toEqual({ s_1: { isSending: false, problem: "Broken." } });
    say(title(12, "New"));
    await settle();
    expect(now().stops.s_1?.problem).toBe("Broken.");
    say(runs(13, "needs_you"));
    await settle();
    expect(now().stops.s_1?.problem).toBe("Broken.");
    say(runs(14, "idle"));
    await settle();
    expect(now().stops).toEqual({});
  });
});

test("nothing that was written for one Mac goes to another", async () => {
  const { live, load, replies, settle, calls, now, say, clock } = start();
  await load();
  live.drafts.set("s_1", "half a");
  live.forms.set("a_9", {});
  replies.messages = async () => {
    throw new Error("no network");
  };
  live.send("s_1", "Hi", "auto");
  await settle();
  live.connect({ ...LOGIN, token: "new" });
  calls.length = 0;
  say(HELLO);
  clock.advance(RESEND_MS);
  await settle();
  expect([now().outbox, live.drafts.size, live.forms.size]).toEqual([[], 0, 0]);
  expect(calls.filter(({ path }) => path.endsWith("/messages"))).toEqual([]);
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

  test("keeps what was typed until the Mac has it", async () => {
    const { live, load, replies } = start();
    await load();
    const works = replies.resolve;
    replies.resolve = async () => refusal("agent_unavailable", "The agent is gone.", 503);
    const form = { value: { picked: [], text: "main" } };
    live.forms.set("a_1", form);
    await live.answer("a_1", ONCE);
    expect(live.forms.get("a_1")).toEqual(form);
    replies.resolve = works;
    await live.answer("a_1", ONCE);
    expect(live.forms.has("a_1")).toBe(false);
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

  describe("to a risky request", () => {
    const risky = async () => {
      const all = start();
      await all.load();
      all.say({
        ...{ seq: 11, type: "approval_request" },
        approval: approval("a_2", { title: "Delete it", risk: ["destructive"] }),
      });
      await all.settle();
      all.calls.length = 0;
      return all;
    };

    test("is sent once the phone knows who it is", async () => {
      const { live, calls, asked } = await risky();
      await live.answer("a_2", ONCE);
      expect(asked).toEqual(['Allow "Delete it"?']);
      expect(calls).toEqual([{ path: "/v1/approvals/a_2/resolve", body: ONCE }]);
    });

    test("is never sent when that fails, and can be given again", async () => {
      const { live, calls, person, now } = await risky();
      person.says = async () => ({ success: false, error: "user_cancel" });
      await live.answer("a_2", ONCE);
      expect(calls).toEqual([]);
      expect(now().answers.a_2).toMatchObject({
        ...{ isSending: false, problem: expect.stringContaining("Nothing was allowed") },
      });
      person.says = async () => ({ success: true });
      await live.answer("a_2", ONCE);
      expect(calls.length).toBe(1);
    });

    test("is not sent if the request was closed meanwhile", async () => {
      const { live, calls, person, say, settle, now } = await risky();
      let confirm = (_: PersonResult): void => undefined;
      person.says = () =>
        new Promise((resolve) => {
          confirm = resolve;
        });
      const sent = live.answer("a_2", ONCE);
      say(closed(12, "a_2"));
      await settle();
      confirm({ success: true });
      await sent;
      expect([calls, now().answers]).toEqual([[], {}]);
    });

    test("so does one that is for good, which names the whole command", async () => {
      const { live, calls, asked, person, now } = await risky();
      person.says = async () => ({ success: false, error: "user_cancel" });
      await live.answer("a_1", { decision: "allow_always" });
      expect(asked).toEqual(['Always allow "ls" in this project?']);
      expect([calls.length, now().answers.a_1?.isSending]).toEqual([0, false]);
      person.says = async () => ({ success: true });
      await live.answer("a_1", { decision: "allow_always" });
      expect(calls[0]?.body).toEqual({ decision: "allow_always" });
    });

    test("needs nothing to be denied, and neither does an ordinary one", async () => {
      const { live, calls, asked } = await risky();
      await live.answer("a_2", { decision: "deny" });
      await live.answer("a_1", ONCE);
      expect([asked, calls.length]).toEqual([[], 2]);
    });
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

describe("a new chat", () => {
  const CHAT: NewChat = { cwd: "/work/fruit", model: "hub/free", thinking: "low" };
  const unreachable = async (): Promise<Response> => {
    throw new Error("no network");
  };
  const ready = async () => {
    const all = start();
    await all.load();
    all.calls.length = 0;
    const ids = () =>
      all.calls.map(({ body }) => (body as { clientReqId?: string } | undefined)?.clientReqId);
    return { ...all, ids };
  };

  test("loads folders and models, and keeps them while it looks again", async () => {
    const { live, now, replies } = await ready();
    expect(now().choices).toBeNull();
    const loading = live.loadChoices();
    expect(now().choices).toEqual({ state: "loading", folders: [], models: [] });
    await loading;
    const loaded = { state: "ready" as const, folders: [FOLDER], models: [MODEL] };
    expect(now().choices).toEqual(loaded);
    replies.folders = unreachable;
    const again = live.loadChoices();
    expect(now().choices).toEqual(loaded);
    await again;
    expect(now().choices).toEqual(loaded);
  });

  test("says why they could not be loaded, and can try again", async () => {
    const { live, now, replies } = await ready();
    const { models } = replies;
    replies.models = async () => refusal("agent_unavailable", "pi is not installed.", 503);
    await live.loadChoices();
    expect(now().choices).toMatchObject({ state: "failed", problem: "pi is not installed." });
    replies.models = models;
    await live.loadChoices();
    expect(now().choices?.state).toBe("ready");
  });

  test("starts once, however often Start is tapped", async () => {
    const { live, now, calls } = await ready();
    const both = [live.startChat(CHAT), live.startChat(CHAT)];
    expect(now().starting).toEqual({ isSending: true });
    expect(await Promise.all(both)).toEqual(["s_new", null]);
    expect(calls).toEqual([
      { path: "/v1/sessions", body: { ...CHAT, agent: "pi", clientReqId: "cm_1" } },
    ]);
    expect(now().starting).toBeNull();
  });

  test("keeps its ID until it is known to have started, so that no second one can", async () => {
    const { live, now, replies, ids } = await ready();
    const { sessions } = replies;
    replies.sessions = unreachable;
    expect(await live.startChat(CHAT)).toBeNull();
    expect(now().starting).toEqual({ isSending: false, problem: "Can't reach your Mac." });
    replies.sessions = sessions;
    expect(await live.startChat(CHAT)).toBe("s_new");
    await live.startChat(CHAT);
    expect(ids()).toEqual(["cm_1", "cm_1", "cm_1", "cm_2"]);
  });

  test("gets a new ID if it is another chat, or if the Mac can't tell what happened", async () => {
    const { live, now, replies, ids } = await ready();
    replies.sessions = async () => refusal("conflict", "This may have started already.", 409);
    await live.startChat(CHAT);
    expect(now().starting?.problem).toBe("This may have started already.");
    replies.sessions = async () => refusal("bad_request", "No.", 400);
    await live.startChat(CHAT);
    await live.startChat(CHAT);
    await live.startChat({ ...CHAT, cwd: "/work/other" });
    expect(ids()).toEqual(["cm_1", "cm_2", "cm_2", "cm_3"]);
    await live.loadChoices();
    expect(now().starting).toBeNull();
  });

  test("does nothing without a Mac, and forgets everything with the next one", async () => {
    const lonely = start(null);
    await lonely.live.start();
    await lonely.live.loadChoices();
    expect(await lonely.live.startChat(CHAT)).toBeNull();
    expect([lonely.calls, lonely.now().choices]).toEqual([[], null]);

    const { live, now } = await ready();
    const both = [live.loadChoices(), live.startChat(CHAT)];
    live.connect({ ...LOGIN, token: "new" });
    expect((await Promise.all(both))[1]).toBeNull();
    expect([now().choices, now().starting]).toEqual([null, null]);
  });
});

describe("what is always allowed", () => {
  const ready = async () => {
    const all = start();
    await all.load();
    all.calls.length = 0;
    return all;
  };

  test("is loaded, and says why if it can't be", async () => {
    const { live, now, replies } = await ready();
    const { rules } = replies;
    replies.rules = async () => refusal("internal", "Broken.", 500);
    const loading = live.loadRules();
    expect(now().rules).toEqual({ state: "loading", list: [] });
    await loading;
    expect(now().rules).toEqual({ state: "failed", list: [], problem: "Broken." });
    replies.rules = rules;
    await live.loadRules();
    expect(now().rules).toMatchObject({ state: "ready", list: [RULE] });
  });

  test("is only taken off the list once the Mac has removed it", async () => {
    const { live, now, replies, calls } = await ready();
    await live.loadRules();
    const { unrule } = replies;
    replies.unrule = async () => refusal("internal", "Broken.", 500);
    await live.removeRule("r_1");
    expect(now().rules).toMatchObject({ state: "ready", list: [RULE], problem: "Broken." });
    replies.unrule = unrule;
    await live.removeRule("r_1");
    expect(now().rules).toEqual({ state: "ready", list: [] });
    expect(calls.at(-1)?.path).toBe("/v1/rules/r_1");
  });

  test("one that is already gone is no problem, and nothing happens without a Mac", async () => {
    const { live, now, replies } = await ready();
    await live.loadRules();
    replies.unrule = async () => refusal("not_found", "Gone.", 404);
    await live.removeRule("r_1");
    expect(now().rules).toEqual({ state: "ready", list: [] });
    const lonely = start(null);
    await lonely.live.start();
    await lonely.live.loadRules();
    await lonely.live.removeRule("r_1");
    expect([lonely.calls, lonely.now().rules]).toEqual([[], null]);
  });
});

test("a request can be looked up, or it says why not", async () => {
  const { live, load, replies, calls } = start();
  expect(await live.findApproval("a_1")).toEqual({});
  await load();
  expect(await live.findApproval("a_1")).toEqual({ approval: approval("a_1") });
  expect(calls.at(-1)?.path).toBe("/v1/approvals/a_1");
  replies.approval = async () => refusal("not_found", "This is no longer available.", 404);
  expect(await live.findApproval("a_1")).toEqual({ problem: "This is no longer available." });
});

describe("notifications", () => {
  const PATH = "/v1/settings/notifications";
  const on = { ...SETTINGS, isOn: true };

  test("are loaded, and say why if that fails", async () => {
    const { live, load, now, replies } = start();
    await live.loadNotifications();
    expect(now().notifications).toBeNull();
    await load();
    const { notify } = replies;
    replies.notify = async () => refusal("internal", "Broken.", 500);
    const loading = live.loadNotifications();
    expect(now().notifications).toEqual({ state: "loading" });
    await loading;
    expect(now().notifications).toEqual({ state: "failed", problem: "Broken." });
    // There is nothing to change yet.
    await live.setNotifications(true);
    expect(now().notifications?.state).toBe("failed");
    replies.notify = notify;
    await live.loadNotifications();
    expect(now().notifications).toEqual({ state: "ready", settings: SETTINGS });
  });

  test("change once the Mac has done it, one thing at a time", async () => {
    const { live, load, now, calls, replies } = start();
    await load();
    await live.loadNotifications();
    calls.length = 0;
    replies.notify = async () => Response.json(on);
    const both = [live.setNotifications(true), live.testNotifications()];
    expect(now().notifications).toEqual({ state: "ready", settings: SETTINGS, isBusy: true });
    await Promise.all(both);
    expect(calls).toEqual([{ path: PATH, body: { isOn: true } }]);
    expect(now().notifications).toEqual({ state: "ready", settings: on });
    replies.notify = async () => refusal("internal", "Broken.", 500);
    await live.setNotifications(false);
    expect(now().notifications).toEqual({ state: "ready", settings: on, problem: "Broken." });
  });

  test("can be tried, and say what went wrong", async () => {
    const { live, load, now, calls, replies } = start();
    await load();
    await live.loadNotifications();
    await live.testNotifications();
    expect(calls.at(-1)?.path).toBe(`${PATH}/test`);
    const ready = { state: "ready" as const, settings: SETTINGS };
    expect(now().notifications).toEqual({ ...ready, wasSent: true });
    replies.tryOut = async () => refusal("internal", "Your Mac can't reach ntfy.", 500);
    await live.testNotifications();
    expect(now().notifications).toEqual({ ...ready, problem: "Your Mac can't reach ntfy." });
  });

  test("the Mac learns where the app is, until it has understood", async () => {
    const link = "exp://192.0.2.1:8081/--/";
    const { calls, load, replies, line, live, say, settle } = start(LOGIN, {}, { appLink: link });
    const told = () => calls.filter(({ path }) => path === PATH);
    const again = async () => {
      line().onclose?.({ code: 1006 });
      live.refresh();
      say(HELLO);
      await settle();
    };
    replies.notify = async () => refusal("internal", "Broken.", 500);
    await load();
    expect(told()).toEqual([{ path: PATH, body: { link } }]);
    replies.notify = async () => Response.json(SETTINGS);
    await again();
    expect(told()).toHaveLength(2);
    await again();
    expect(told()).toHaveLength(2);
  });
});

describe("auto edits", () => {
  const PATH = "/v1/sessions/s_1/mode";

  test("take the owner of the phone to turn on, and nobody to turn off", async () => {
    const { live, load, calls, asked, person, now } = start();
    await load();
    calls.length = 0;
    person.says = async () => ({ success: false, error: "user_cancel" });
    await live.setAutoEdits("s_1", true);
    expect(asked).toEqual(['Let the agent edit files in "Fruit shop" without asking?']);
    expect([calls.length, now().modes.s_1?.isSending]).toEqual([0, false]);
    expect(now().modes.s_1?.problem).toContain("didn't confirm");
    person.says = async () => ({ success: true });
    const both = [live.setAutoEdits("s_1", true), live.setAutoEdits("s_1", true)];
    expect(now().modes).toEqual({ s_1: { isSending: true } });
    await Promise.all(both);
    await live.setAutoEdits("s_1", false);
    expect(asked.length).toBe(2);
    expect(calls).toEqual([
      { path: PATH, body: { approvalMode: "auto_edits" } },
      { path: PATH, body: { approvalMode: "ask" } },
    ]);
    expect(now().modes).toEqual({});
  });

  test("say why it did not work, and do nothing for a chat that isn't there", async () => {
    const { live, load, calls, now, replies } = start();
    await live.setAutoEdits("s_1", false);
    await load();
    calls.length = 0;
    await live.setAutoEdits("s_9", false);
    expect(calls).toEqual([]);
    replies.mode = async () => refusal("internal", "Broken.", 500);
    await live.setAutoEdits("s_1", false);
    expect(now().modes).toEqual({ s_1: { isSending: false, problem: "Broken." } });
  });

  test("are not turned on at another Mac than the one that was meant", async () => {
    const { live, load, calls, person, now } = start();
    await load();
    calls.length = 0;
    let confirm = (_: PersonResult): void => undefined;
    person.says = () =>
      new Promise((resolve) => {
        confirm = resolve;
      });
    const sent = live.setAutoEdits("s_1", true);
    live.connect({ ...LOGIN, token: "new" });
    confirm({ success: true });
    await sent;
    expect(calls.filter(({ path }) => path === PATH)).toEqual([]);
    expect(now().modes).toEqual({});
  });
});

describe("a chat that is deleted", () => {
  test("is gone at once, with what was still to be sent and its draft", async () => {
    const { live, load, calls, now, replies } = start();
    expect(await live.deleteChat("s_1")).toBe(false);
    await load();
    live.drafts.set("s_1", "half");
    replies.messages = async () => refusal("internal", "Broken.", 500);
    live.send("s_1", "hi", "auto");
    const gate = Promise.withResolvers<Response>();
    replies.remove = () => gate.promise;
    calls.length = 0;
    const gone = live.deleteChat("s_1");
    expect(now().removals).toEqual({ s_1: { isSending: true } });
    expect(now().app.sessions.s_1).toBeDefined();
    // A second tap changes nothing.
    expect(await live.deleteChat("s_1")).toBe(false);
    gate.resolve(new Response(null, { status: 204 }));
    expect(await gone).toBe(true);
    expect(calls.filter(({ path }) => path === "/v1/sessions/s_1").length).toBe(1);
    expect([now().app.sessions, now().app.approvals, now().removals]).toEqual([{}, {}, {}]);
    expect(now().outbox).toEqual([]);
    expect(live.drafts.has("s_1")).toBe(false);
  });

  test("stays if the Mac can't do it, and one that is gone already counts as done", async () => {
    const { live, load, now, replies } = start();
    await load();
    replies.remove = async () => refusal("internal", "This chat could not be deleted.", 500);
    expect(await live.deleteChat("s_1")).toBe(false);
    const problem = "This chat could not be deleted.";
    expect(now().removals).toEqual({ s_1: { isSending: false, problem } });
    expect(now().app.sessions.s_1).toBeDefined();
    replies.remove = async () => refusal("not_found", "Gone.", 404);
    expect(await live.deleteChat("s_1")).toBe(true);
    expect(now().app.sessions).toEqual({});
  });

  test("says nothing any more once the phone belongs to another Mac", async () => {
    const { live, load, now, replies } = start();
    await load();
    const gate = Promise.withResolvers<Response>();
    replies.remove = () => gate.promise;
    const gone = live.deleteChat("s_1");
    live.connect({ ...LOGIN, token: "new" });
    gate.resolve(new Response(null, { status: 204 }));
    expect(await gone).toBe(false);
    expect(now().removals).toEqual({});
  });
});

describe("a model that is changed", () => {
  const PATH = "/v1/sessions/s_1/model";

  test("regression: is what the screens show at once, and nobody is asked who they are", async () => {
    const { live, load, calls, asked, now, replies } = start();
    await live.setModel("s_1", { model: "hub/free" });
    await load();
    calls.length = 0;
    const wanted = { model: "hub/free", thinking: "low" };
    const made = session("s_1", { ...wanted, modelDisplay: "Free" });
    replies.model = async () => Response.json({ session: made });
    const sent = live.setModel("s_1", wanted);
    expect(now().switches).toEqual({ s_1: { isSending: true, wanted } });
    expect(now().modes).toEqual({});
    await sent;
    expect(calls).toEqual([{ path: PATH, body: wanted }]);
    expect([asked, now().switches]).toEqual([[], {}]);
    // The answer counts, even if the line is slower.
    expect(now().app.sessions.s_1).toMatchObject({ ...wanted, modelDisplay: "Free" });
  });

  test("goes back to what it was, and says why, if the agent refuses", async () => {
    const { live, load, now, replies } = start();
    await load();
    const before = now().app.sessions.s_1;
    replies.model = async () => refusal("agent_unavailable", "pi said no.", 503);
    await live.setModel("s_1", { model: "hub/free" });
    expect(now().switches).toEqual({ s_1: { isSending: false, problem: "pi said no." } });
    expect(now().app.sessions.s_1).toEqual(before);
    replies.model = async () => Response.json({ session: session() });
    await live.setModel("s_1", { model: "hub/free" });
    expect(now().switches).toEqual({});
  });

  test("can be changed again right away, and the last one counts", async () => {
    const { live, load, calls, now, replies } = start();
    await load();
    calls.length = 0;
    const gate = Promise.withResolvers<Response>();
    replies.model = () => gate.promise;
    const first = live.setModel("s_1", { model: "hub/free" });
    await live.setModel("s_1", { thinking: "low" });
    await live.setModel("s_1", { thinking: "max" });
    const last = { model: "hub/free", thinking: "max" };
    expect(now().switches).toEqual({ s_1: { isSending: true, wanted: last } });
    replies.model = async () => Response.json({ session: session("s_1", last) });
    // What was refused meanwhile isn't news any more.
    gate.resolve(refusal("internal", "Broken.", 500));
    await first;
    expect(calls).toEqual([
      { path: PATH, body: { model: "hub/free" } },
      { path: PATH, body: last },
    ]);
    expect(now().switches).toEqual({});
    expect(now().app.sessions.s_1).toMatchObject(last);
  });

  test("says nothing any more once the phone belongs to another Mac", async () => {
    const { live, load, now, replies } = start();
    await load();
    const gate = Promise.withResolvers<Response>();
    replies.model = () => gate.promise;
    const sent = live.setModel("s_1", { thinking: "low" });
    live.connect({ ...LOGIN, token: "new" });
    gate.resolve(refusal("internal", "Broken.", 500));
    await sent;
    expect(now().switches).toEqual({});
  });
});
