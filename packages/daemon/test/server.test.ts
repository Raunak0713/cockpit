import { afterAll, describe, expect, test } from "bun:test";
import {
  API_ERROR_STATUS,
  type ApiErrorCode,
  isApiErrorBody,
  isFoldersResponse,
  isInboxSnapshot,
  isItemsPage,
  isModelsResponse,
  isNotificationSettings,
  isRulesResponse,
} from "@cockpit/protocol";
import { FakeAdapter } from "../src/adapters/fake.ts";
import { addDevice, MAX_FAILURES } from "../src/auth.ts";
import { MAX_BODY_BYTES, MAX_DISCARD_BYTES } from "../src/body.ts";
import { IDLE_SECONDS, type RunningServer, startServer } from "../src/server.ts";
import { type Core, type CoreOptions, startCore } from "./helpers/core.ts";
import { PuppetAdapter } from "./helpers/puppet.ts";
import { approval, tempFolders } from "./helpers/samples.ts";

const folders = tempFolders();
const running: Array<{ core: Core; server: RunningServer }> = [];
afterAll(async () => {
  for (const { core, server } of running) {
    await server.stop();
    await core.stop();
  }
  folders.clean();
});

interface Reply {
  status: number;
  body: unknown;
  headers: Headers;
}

function start(agent: FakeAdapter = new FakeAdapter({ stepMs: 0 }), options: CoreOptions = {}) {
  const core = startCore(folders.make(), [agent], options);
  const server = startServer({
    ...core,
    ...{ port: 0, hosts: ["127.0.0.1"], allowPlainHttp: false, names: ["My-Mac.ts.net"] },
    ...{ name: "Test Mac", version: "1.2.3" },
  });
  running.push({ core, server });
  const phone = addDevice(core.store, "My iPhone", 1);
  const base = `http://127.0.0.1:${server.port}`;
  /** `GET /path` or `POST /path`. Logged in, unless the headers say otherwise. */
  const call = async (
    what: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<Reply> => {
    const [method = "GET", path = "/"] = what.split(" ");
    const raw = typeof body === "string" || body instanceof ReadableStream;
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { Authorization: `Bearer ${phone.token}`, ...headers },
      ...(body === undefined ? {} : { body: raw ? body : JSON.stringify(body) }),
    });
    const text = await response.text();
    return {
      status: response.status,
      body: text === "" ? undefined : JSON.parse(text),
      headers: response.headers,
    };
  };
  return { ...core, server, phone, base, call };
}

/** Checks the whole error: its shape, its code and the status that goes with it. */
function expectError(reply: Reply, code: ApiErrorCode, message?: unknown): void {
  expect(isApiErrorBody(reply.body)).toBe(true);
  expect(reply.body).toMatchObject({ error: { code, ...(message ? { message } : {}) } });
  expect(reply.status).toBe(API_ERROR_STATUS[code]);
}

describe("who gets in", () => {
  test("health needs no login, and tells only ok and the version", async () => {
    const { base, call } = start();
    const response = await fetch(`${base}/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, version: "1.2.3" });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expectError(await call("POST /health", {}), "not_found");
  });

  test("a wrong host gets 403, even for health and with the right token", async () => {
    const { call } = start();
    for (const host of ["evil.example", "127.0.0.1.evil.example", "192.168.1.2:4318", "x y"]) {
      for (const path of ["GET /health", "GET /v1/me"]) {
        const reply = await call(path, undefined, { Host: host });
        expectError(reply, "forbidden", "This address is not allowed.");
      }
    }
  });

  test("this Mac's own names work, with any port", async () => {
    const { call } = start();
    for (const host of ["localhost", "LOCALHOST:1", "127.0.0.1", "my-mac.ts.net"]) {
      expect((await call("GET /v1/me", undefined, { Host: host })).status).toBe(200);
    }
  });

  test("a web page gets 403, and Android's own origin is fine", async () => {
    const { call, base } = start();
    for (const Origin of ["https://evil.example", "null", "http://localhost:3000"]) {
      const reply = await call("GET /health", undefined, { Origin });
      expectError(reply, "forbidden", "Web pages can't use Cockpit.");
    }
    expect((await call("GET /v1/me", undefined, { Origin: base })).status).toBe(200);
    const android = { Host: "my-mac.ts.net", Origin: "https://my-mac.ts.net" };
    expect((await call("GET /v1/me", undefined, android)).status).toBe(200);
  });

  test("without a good token, nothing else can be learned", async () => {
    const { call, base, store, phone } = start();
    for (const path of ["/v1/me", "/v1/snapshot", "/v1/sessions/s_1", "/nowhere"]) {
      const response = await fetch(`${base}${path}`);
      expect(response.status).toBe(401);
      expect(response.headers.get("access-control-allow-origin")).toBeNull();
    }
    expectError(
      await call("GET /v1/me", undefined, { Authorization: "Bearer a.b" }),
      "unauthorized",
    );
    expect((await call("GET /v1/me")).status).toBe(200);
    store.revokeDevice(phone.id, 1);
    expectError(await call("GET /v1/me"), "unauthorized");
  });

  test("guessing is slowed down, and the phone still works", async () => {
    const { call } = start();
    const guess = () => call("GET /v1/me", undefined, { Authorization: "Bearer a.b" });
    for (let i = 0; i < MAX_FAILURES; i++) expectError(await guess(), "unauthorized");
    const refused = await guess();
    expectError(refused, "rate_limited");
    expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(50);
    expect((await call("GET /v1/me")).status).toBe(200);
  });
});

describe("bodies", () => {
  test("one that is too large is refused, whether or not it tells its size", async () => {
    const { call, base } = start();
    const big = "x".repeat(MAX_BODY_BYTES + 1);
    const reply = await call("POST /v1/sessions", big);
    expectError(reply, "too_large", "That is too much to send at once.");
    expect((await fetch(`${base}/v1/sessions`, { method: "POST", body: big })).status).toBe(413);
    const silent = new ReadableStream<Uint8Array>({
      start(controller) {
        const half = new Uint8Array(MAX_BODY_BYTES / 2 + 1).fill(32);
        controller.enqueue(half);
        controller.enqueue(half);
        controller.close();
      },
    });
    expectError(await call("POST /v1/sessions", silent), "too_large");
    expect(MAX_BODY_BYTES).toBe(1_048_576);
  });

  test("regression: a refused body is never taken for the next request", async () => {
    const big = "x".repeat(MAX_BODY_BYTES + 1);
    // It only went wrong on a fresh connection, and then about every second time.
    for (let round = 0; round < 10; round++) {
      const { base, call, server } = start();
      const noLogin = { method: "POST", body: big };
      expect((await call("POST /v1/sessions", big)).status).toBe(413);
      expect((await call("POST /nowhere", "x".repeat(MAX_BODY_BYTES))).status).toBe(404);
      for (const path of ["/v1/sessions", "/health"]) {
        expect((await fetch(`${base}${path}`, noLogin)).status).toBe(413);
      }
      const wrongHost = { Host: "evil.example" };
      expect((await call("POST /v1/sessions", big, wrongHost)).status).toBe(403);
      expect((await call("GET /v1/me")).status).toBe(200);
      await server.stop();
    }
  });

  test("a body beyond even that is refused as well", async () => {
    const { call, base } = start();
    const huge = "x".repeat(MAX_DISCARD_BYTES + 1);
    expect((await fetch(`${base}/v1/sessions`, { method: "POST", body: huge })).status).toBe(413);
    const mega = new Uint8Array(MAX_BODY_BYTES).fill(32);
    const endless = new ReadableStream<Uint8Array>({
      pull: (controller) => controller.enqueue(mega),
    });
    expectError(await call("POST /v1/sessions", endless), "too_large");
    expect(MAX_DISCARD_BYTES).toBe(8_388_608);
  });

  test("one of exactly the largest size is read", async () => {
    const { call } = start();
    const filled = `{"agent":"x"${" ".repeat(MAX_BODY_BYTES - 13)}}`;
    expect(filled).toHaveLength(MAX_BODY_BYTES);
    expectError(
      await call("POST /v1/sessions", filled),
      "bad_request",
      "That is not a valid session.",
    );
  });

  test("text that is not JSON, or not even text, is refused before anyone looks at it", async () => {
    const { call } = start();
    const broken = new ReadableStream<Uint8Array>({
      start(controller) {
        // A valid JSON string, apart from one byte that no text can have.
        controller.enqueue(new Uint8Array([0x22, 0xff, 0x22]));
        controller.close();
      },
    });
    for (const body of ["{", broken]) {
      const reply = await call("POST /v1/sessions", body);
      expectError(reply, "bad_request", "The request is not valid JSON.");
    }
  });

  test.each(["{", "", "nope", "[]", "null", "1"])("%p is a bad request", async (body) => {
    expectError(await start().call("POST /v1/sessions", body), "bad_request");
  });
});

describe("reading", () => {
  test("me, the snapshot and one session", async () => {
    const { call, create, phone, store } = start();
    const session = await create();
    expect((await call("GET /v1/me")).body).toEqual({
      device: { id: phone.id, name: "My iPhone" },
      daemon: { id: store.daemonId, name: "Test Mac", version: "1.2.3" },
    });
    const snapshot = (await call("GET /v1/snapshot")).body;
    expect(isInboxSnapshot(snapshot)).toBe(true);
    expect(snapshot).toMatchObject({ sessions: [session] });
    expect((await call(`GET /v1/sessions/${session.id}`)).body).toEqual({ session });
  });

  test("items come in pages, newest page first", async () => {
    const { call, create, settled } = start();
    const { id } = await create("long");
    await settled(id);
    const page = async (query: string) => {
      const { body } = await call(`GET /v1/sessions/${id}/items${query}`);
      if (!isItemsPage(body)) throw new Error("not a page");
      return body;
    };
    const newest = await page("");
    expect([newest.items.length, newest.hasMore]).toEqual([100, true]);
    expect(newest.items.at(-1)?.kind).toBe("turn_summary");
    const older = await page(`?limit=2&before=${newest.items[0]?.seq}`);
    expect(older.items.map((i) => i.text)).toEqual(["Item 400", "Item 401"]);
    expect((await page("?limit=200")).items).toHaveLength(200);
  });

  test.each(["limit=0", "limit=201", "limit=x", "limit=", "before=-1", "before=1.5", "limit=1e2"])(
    "?%s is a bad request",
    async (query) => {
      const { call, create } = start();
      const { id } = await create();
      expectError(await call(`GET /v1/sessions/${id}/items?${query}`), "bad_request");
    },
  );

  test("what isn't there is not found", async () => {
    const { call } = start();
    for (const what of [
      "GET /v1/sessions/s_x",
      "GET /v1/sessions/s_x/items",
      "GET /v1/approvals/a_x",
      "GET /v1/sessions/",
      "GET /v1/sessions/items",
      "GET /v1/sessions/a/b/items",
      "GET /v1/approvals/a/b",
      "GET /v1/sessions",
      "GET /v1/me/more",
      "GET /nowhere",
      "DELETE /v1/me",
    ]) {
      expectError(await call(what), "not_found", expect.stringContaining("no longer available."));
    }
    const message = { clientMsgId: "c", text: "hi", disposition: "auto" };
    expectError(await call("POST /v1/sessions/s_x/messages", message), "not_found");
    expectError(await call("POST /v1/sessions/s_x/stop"), "not_found");
    expectError(await call("POST /v1/sessions/s_x/read"), "not_found");
    expectError(await call("DELETE /v1/sessions/s_x"), "not_found");
    const allow = { decision: "allow_once" };
    expectError(await call("POST /v1/approvals/a_x/resolve", allow), "not_found");
  });
});

describe("acting", () => {
  test("from a prompt to an approved command, all through the API", async () => {
    const { call, cwd, pending, settled, hub } = start();
    const made = await call("POST /v1/sessions", { agent: "pi", cwd, prompt: "run it" });
    expect(made.status).toBe(200);
    const id = hub.inboxSnapshot().sessions[0]?.id ?? "";
    expect(made.body).toMatchObject({ session: { id } });
    const question = (await pending(id))[0]?.id;
    expect((await call(`GET /v1/approvals/${question}`)).body).toMatchObject({
      approval: { id: question, status: "pending" },
    });
    const path = `POST /v1/approvals/${question}/resolve`;
    expectError(await call(path, { decision: "cancel" }), "bad_request");
    const answered = await call(path, { decision: "allow_once" });
    expect(answered.body).toMatchObject({
      approval: { status: "resolved", resolution: { decision: "allow_once", by: "phone" } },
    });
    expectError(await call(path, { decision: "deny" }), "conflict", "This was already answered.");
    expect(await settled(id)).toBe("idle");
  });

  test("the audit log knows which phone answered", async () => {
    const { call, create, pending, store, phone } = start();
    const { id } = await create("run");
    const question = (await pending(id))[0]?.id;
    await call(`POST /v1/approvals/${question}/resolve`, { decision: "deny" });
    expect(store.listAudit(1)[0]).toMatchObject({ action: "approval.deny", deviceId: phone.id });
  });

  test("stop returns the messages it dropped", async () => {
    const { call, create, pending, status } = start();
    const { id } = await create("run");
    await pending(id);
    const message = { clientMsgId: "c", text: "later", disposition: "follow_up" };
    await call(`POST /v1/sessions/${id}/messages`, message);
    expect((await call(`POST /v1/sessions/${id}/stop`)).body).toEqual({ clearedQueue: ["later"] });
    expect(status(id)).toBe("idle");
  });

  test("a deleted chat is gone for everyone, and that is written down without its title", async () => {
    const { call, create, pending, hub, store, phone } = start();
    const { id } = await create("run");
    await pending(id);
    const reply = await call(`DELETE /v1/sessions/${id}`);
    expect([reply.status, reply.body]).toEqual([204, undefined]);
    expect(hub.inboxSnapshot()).toMatchObject({ sessions: [], approvals: [] });
    expectError(await call(`GET /v1/sessions/${id}/items`), "not_found");
    expectError(await call(`DELETE /v1/sessions/${id}`), "not_found");
    const written = store.listAudit(10).filter(({ action }) => action === "session.delete");
    expect(written).toMatchObject([{ sessionId: id, deviceId: phone.id }]);
    expect(written[0]?.detail).toBeUndefined();
  });

  test("read clears the unread mark", async () => {
    const { call, create, settled, hub } = start();
    const { id } = await create("say hi");
    await settled(id);
    expect(hub.getSession(id)?.unread).toBe(true);
    const reply = await call(`POST /v1/sessions/${id}/read`);
    expect([reply.status, reply.body]).toEqual([204, undefined]);
    expect(hub.getSession(id)?.unread).toBe(false);
  });

  test("the folder is checked", async () => {
    const { call } = start();
    expectError(await call("POST /v1/sessions", { agent: "pi", cwd: "/" }), "bad_request");
  });

  test.each([
    ["no id", { text: "hi", disposition: "auto" }],
    ["no text", { clientMsgId: "c", text: "  ", disposition: "auto" }],
    ["a wrong disposition", { clientMsgId: "c", text: "hi", disposition: "now" }],
    ["no object", ["hi"]],
  ])("a message with %s is a bad request", async (_name, message) => {
    const agent = new PuppetAdapter();
    const { call, create } = start(agent);
    const { id } = await create();
    expectError(await call(`POST /v1/sessions/${id}/messages`, message), "bad_request");
    expect(agent.puppets[0]?.calls).toEqual([]);
  });

  test("the session in the path wins over one in the body", async () => {
    const agent = new PuppetAdapter();
    const { call, create } = start(agent);
    const { id } = await create();
    const other = await create();
    const message = { clientMsgId: "c", text: "hi", disposition: "auto", sessionId: other.id };
    await call(`POST /v1/sessions/${id}/messages`, message);
    expect(agent.puppets.map((p) => p.calls)).toEqual([["send hi"], []]);
  });
});

describe("repeats", () => {
  const hello = { clientMsgId: "c", text: "hi", disposition: "auto" };

  test("the same message is sent once, even twice at the same time", async () => {
    const agent = new PuppetAdapter();
    const { call, create } = start(agent);
    const { id } = await create();
    const path = `POST /v1/sessions/${id}/messages`;
    const replies = await Promise.all([call(path, hello), call(path, hello)]);
    replies.push(await call(path, hello));
    expect(replies.map((r) => r.body)).toEqual(Array(3).fill({ status: "sent" }));
    expect(agent.puppets[0]?.calls).toEqual(["send hi"]);
    const other = await create();
    await call(`POST /v1/sessions/${other.id}/messages`, hello);
    expect(agent.puppets[1]?.calls).toEqual(["send hi"]);
  });

  test("after a crash or an unclear failure, it says so and doesn't send again", async () => {
    const agent = new PuppetAdapter();
    const { call, create, store } = start(agent);
    const { id } = await create();
    const path = `POST /v1/sessions/${id}/messages`;
    store.rememberRequest(`message:${id}:before`, 1);
    const crashed = await call(path, { ...hello, clientMsgId: "before" });
    expect(crashed.body).toEqual({ status: "maybe_sent" });
    agent.onSend = () => Promise.reject(new Error("pipe"));
    expect((await call(path, hello)).body).toEqual({ status: "maybe_sent" });
    agent.onSend = async () => undefined;
    expect((await call(path, hello)).body).toEqual({ status: "maybe_sent" });
    expect(agent.puppets[0]?.calls).toEqual(["send hi"]);
  });

  test("a double tap on Start makes one session", async () => {
    const { call, cwd, hub, store } = start();
    const input = { agent: "pi", cwd, clientReqId: "r" };
    const replies = await Promise.all([
      call("POST /v1/sessions", input),
      call("POST /v1/sessions", input),
    ]);
    expect(replies.map((r) => r.status)).toEqual([200, 200]);
    expect(hub.inboxSnapshot().sessions).toHaveLength(1);
    store.rememberRequest("session:crashed", 1);
    const unclear = await call("POST /v1/sessions", { ...input, clientReqId: "crashed" });
    expectError(unclear, "conflict", "This may have started already. Check your sessions.");
    expect(hub.inboxSnapshot().sessions).toHaveLength(1);
  });

  test("a start that was refused can be tried again", async () => {
    const agent = new PuppetAdapter();
    const { call, cwd } = start(agent);
    const input = { agent: "pi", cwd, clientReqId: "r" };
    agent.onAttach = () => Promise.reject(new Error("no"));
    expectError(await call("POST /v1/sessions", input), "agent_unavailable");
    agent.onAttach = async () => undefined;
    expect((await call("POST /v1/sessions", input)).status).toBe(200);
  });
});

test("an unexpected error shows nothing of its cause, and the log has no request body", async () => {
  const { call, store, log, warnings } = start();
  store.close();
  const reply = await call("GET /v1/me", undefined, {});
  expectError(reply, "internal", "Something went wrong on the Mac.");
  expect(JSON.stringify(reply.body)).not.toMatch(/database|\.ts|at /i);
  expect(warnings()).toEqual(["a request failed"]);
  expect(log.recent()[0]?.context).toHaveProperty("error");
  running.pop();
});

describe("where it listens", () => {
  const options = (core: Core, hosts: string[], allowPlainHttp: boolean) => ({
    ...core,
    ...{ port: 0, hosts, allowPlainHttp, name: "Test Mac", version: "1" },
  });

  test("refuses anything but this Mac, unless the config says so", async () => {
    const core = startCore(folders.make(), []);
    for (const host of ["0.0.0.0", "192.168.1.2"]) {
      expect(() => startServer(options(core, ["127.0.0.1", host], false))).toThrow(
        `Refusing to listen on ${host}`,
      );
    }
    const server = startServer(options(core, ["127.0.0.1", "0.0.0.0"].slice(1), true));
    const response = await fetch(`http://127.0.0.1:${server.port}/health`);
    expect(response.status).toBe(200);
    await server.stop();
    await core.stop();
  });

  test("a request that is being answered is finished before it stops", async () => {
    const agent = new PuppetAdapter();
    const { call, cwd, server } = start(agent);
    const ready = Promise.withResolvers<void>();
    const asked = new Promise<void>((resolve) => {
      agent.onAttach = () => {
        resolve();
        return ready.promise;
      };
    });
    const reply = call("POST /v1/sessions", { agent: "pi", cwd });
    await asked;
    const done: string[] = [];
    const answered = reply.then(({ status }) => void done.push(`answered ${status}`));
    const stopped = server.stop().then(() => void done.push("stopped"));
    // Long enough to notice a stop that doesn't wait.
    await Bun.sleep(50);
    expect(done).toEqual([]);
    ready.resolve();
    await Promise.all([answered, stopped]);
    expect(done.toSorted()).toEqual(["answered 200", "stopped"]);
    // An agent may need this long to start, and Bun's own limit is 10 seconds.
    expect(IDLE_SECONDS).toBe(120);
  });

  test("regression: a connection that is still open gets no answer after the stop", async () => {
    for (let round = 0; round < 10; round++) {
      const { call, server } = start();
      expect((await call("GET /health")).status).toBe(200);
      await server.stop();
      expect(call("GET /health")).rejects.toThrow();
    }
  });

  test("while it is stopping, it refuses everything new", async () => {
    const { call, server } = start();
    server.pause();
    for (const path of ["GET /health", "GET /v1/me"]) {
      expectError(await call(path), "agent_unavailable", "Cockpit is stopping.");
    }
  });

  test("a port that is taken is an error, and stop frees it", async () => {
    const core = startCore(folders.make(), []);
    const first = startServer(options(core, ["127.0.0.1"], false));
    const again = { ...options(core, ["127.0.0.1"], false), port: first.port };
    expect(() => startServer(again)).toThrow();
    await first.stop();
    const second = startServer(again);
    expect(second.port).toBe(first.port);
    await second.stop();
    await core.stop();
  });
});

test("an answer for a session that isn't open tells the phone, and closes it", async () => {
  const { call, create, sessions, hub } = start();
  const { id } = await create();
  await sessions.detach(id);
  hub.emit({ type: "approval_request", approval: approval("a_old", { sessionId: id }) });
  const reply = await call("POST /v1/approvals/a_old/resolve", { decision: "allow_once" });
  expectError(reply, "agent_unavailable");
  expect((await call("GET /v1/approvals/a_old")).body).toMatchObject({
    approval: { status: "cancelled" },
  });
});

test("tells what a new session can be made of", async () => {
  const { call, cwd } = start();
  const found = await call("GET /v1/folders");
  expect(isFoldersResponse(found.body)).toBe(true);
  expect(found.body).toEqual({ folders: [{ path: cwd, name: "shop" }] });
  const models = await call("GET /v1/agents/pi/models");
  expect(isModelsResponse(models.body)).toBe(true);
  expect(models.body).toMatchObject({ models: [{ id: "fake-small" }, { id: "fake-large" }] });
  expect((await call("GET /v1/agents/codex/models")).status).toBe(503);
  expect((await call("GET /v1/agents/nobody/models")).status).toBe(404);
  expect((await call("GET /v1/folders", undefined, { Authorization: "" })).status).toBe(401);
});

test("lists what is always allowed, and removes one for good", async () => {
  const { call, store, phone } = start();
  const rule = { id: "r_1", agent: "pi" as const, cwd: "/a", command: "bun test", createdAt: 1 };
  store.addRule(rule, phone.id);
  const found = await call("GET /v1/rules");
  expect(isRulesResponse(found.body)).toBe(true);
  expect(found.body).toEqual({ rules: [rule] });
  expect((await call("DELETE /v1/rules/r_1")).status).toBe(204);
  expect((await call("DELETE /v1/rules/r_1")).status).toBe(404);
  expect((await call("GET /v1/rules")).body).toEqual({ rules: [] });
  expect(store.listAudit(1)).toMatchObject([
    { action: "rule.remove", deviceId: phone.id, detail: "bun test" },
  ]);
});

describe("notifications", () => {
  const PATH = "/v1/settings/notifications";

  test("are turned on and off by a phone, and that is written down", async () => {
    const { call, store, phone } = start();
    const before = await call(`GET ${PATH}`);
    expect(isNotificationSettings(before.body)).toBe(true);
    expect(before.body).toMatchObject({ isOn: false, server: "https://ntfy.example" });
    expect((await call(`POST ${PATH}`, { isOn: true })).body).toMatchObject({ isOn: true });
    await call(`POST ${PATH}`, { isOn: true });
    await call(`POST ${PATH}`, { isOn: false });
    expect(store.listAudit(3)).toMatchObject([
      { action: "notifications.off", deviceId: phone.id },
      { action: "notifications.on", deviceId: phone.id },
    ]);
    expect((await call(`GET ${PATH}`)).body).toEqual(before.body);
    expectError(await call(`POST ${PATH}`, { link: "https://evil.example/" }), "bad_request");
    expect((await call(`GET ${PATH}`, undefined, { Authorization: "" })).status).toBe(401);
  });

  test("can be tried, and a tap opens the app that said where it is", async () => {
    const { call, pushed } = start();
    const link = "exp://192.0.2.1:8081/--/";
    expect((await call(`POST ${PATH}`, { link })).body).toMatchObject({ isOn: false });
    expect((await call(`POST ${PATH}/test`, {})).status).toBe(204);
    expect(pushed).toMatchObject([{ message: "Notifications work", click: link }]);
  });

  test("a try that fails says why", async () => {
    const { call } = start(undefined, { pushStatus: 500 });
    const failed = await call(`POST ${PATH}/test`, {});
    expectError(failed, "internal");
    expect(JSON.stringify(failed.body)).toContain("ntfy refused the message (500).");
  });
});

test("auto edits are turned on and off for one chat, and that is written down", async () => {
  const { call, create, hub, store, phone } = start();
  const { id } = await create();
  const other = await create();
  const on = await call(`POST /v1/sessions/${id}/mode`, { approvalMode: "auto_edits" });
  expect(on.body).toMatchObject({ session: { id, approvalMode: "auto_edits" } });
  expect(hub.getSession(other.id)?.approvalMode).toBe("ask");
  expect(store.listAudit(1)).toMatchObject([
    { action: "mode.auto_edits", sessionId: id, deviceId: phone.id },
  ]);
  await call(`POST /v1/sessions/${id}/mode`, { approvalMode: "ask" });
  expect(hub.getSession(id)?.approvalMode).toBe("ask");
  expectError(await call(`POST /v1/sessions/${id}/mode`, { approvalMode: "all" }), "bad_request");
  const gone = await call("POST /v1/sessions/s_x/mode", { approvalMode: "auto_edits" });
  expectError(gone, "not_found");
});

test("the model and the level of one chat can change, and nonsense is refused", async () => {
  const { call, create, hub } = start();
  const { id } = await create();
  const path = `POST /v1/sessions/${id}/model`;
  const reply = await call(path, { model: "fake-large", thinking: "high" });
  expect(reply.body).toMatchObject({ session: { id, model: "fake-large", thinking: "high" } });
  expect(hub.getSession(id)).toMatchObject({ model: "fake-large", thinking: "high" });
  expectError(await call(path, {}), "bad_request");
  expectError(await call("POST /v1/sessions/s_x/model", { model: "a" }), "not_found");
});
