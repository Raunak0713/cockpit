import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { isRecord, type Session } from "@cockpit/protocol";
import { addDevice } from "../src/auth.ts";
import { Children } from "../src/children.ts";
import {
  changedSettings,
  type Daemon,
  type Env,
  type HostProcess,
  homeFolder,
  lockPath,
  runDaemon,
  startDaemon,
} from "../src/daemon.ts";
import { readLock } from "../src/lock.ts";
import { Store } from "../src/store.ts";
import { createLogger, type LogEntry } from "../src/util/log.ts";
import { Phone } from "./helpers/phone.ts";
import { pretendPi } from "./helpers/real-pi.ts";
import { quietLog, tempFolders } from "./helpers/samples.ts";

const folders = tempFolders();
const daemons: Daemon[] = [];
const spawned: Bun.Subprocess[] = [];
afterAll(async () => {
  await Promise.all(daemons.map((daemon) => daemon.stop()));
  for (const child of spawned) child.kill("SIGKILL");
  folders.clean();
});

/** A home folder with one paired phone and one project. */
function makeHome(config: object = {}) {
  const home = join(folders.make(), "home");
  const made = folders.make();
  const cwd = join(realpathSync(made), "shop");
  mkdirSync(cwd);
  mkdirSync(home);
  writeFileSync(
    join(home, "config.json"),
    JSON.stringify({ repos: { roots: [realpathSync(made)] }, ...config }),
  );
  const store = new Store({ path: join(home, "state.db"), log: quietLog().log });
  const { token, id } = addDevice(store, "My iPhone", 1);
  store.close();
  const env: Env = { COCKPIT_HOME: home, COCKPIT_PORT: "0", COCKPIT_FAKE_AGENT: "1" };
  return { home, cwd, env, token, phoneId: id };
}

function capture() {
  const entries: LogEntry[] = [];
  const log = createLogger({ write: (line) => void entries.push(JSON.parse(line)) });
  return { log, entries, messages: () => entries.map((entry) => entry.message) };
}

async function start(env: Env) {
  const logged = capture();
  const daemon = await startDaemon(env, logged.log);
  daemons.push(daemon);
  return { daemon, base: `http://127.0.0.1:${daemon.port}`, ...logged };
}

async function post(base: string, token: string, path: string, body: unknown): Promise<unknown> {
  const response = await fetch(`${base}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  return response.json();
}

async function create(base: string, token: string, cwd: string, prompt: string): Promise<Session> {
  const reply = await post(base, token, "/v1/sessions", { agent: "pi", cwd, prompt });
  if (!isRecord(reply) || !isRecord(reply.session)) throw new Error(JSON.stringify(reply));
  return reply.session as unknown as Session;
}

describe("one at a time", () => {
  test("a second start is refused, and the first goes on", async () => {
    const { env, home, token } = makeHome();
    const { daemon, base } = await start(env);
    expect(readLock(lockPath(home))).toMatchObject({ pid: process.pid, port: daemon.port });
    expect(startDaemon(env, quietLog().log)).rejects.toThrow("Cockpit is already running");
    await new Phone(base, token).connect();
    await daemon.stop();
    await daemon.stop();
    expect(existsSync(lockPath(home))).toBe(false);
    expect(fetch(`${base}/health`)).rejects.toThrow();
    await (await start(env)).daemon.stop();
  });

  test("a start that fails leaves nothing behind", async () => {
    const { env, home } = makeHome();
    const { daemon } = await start(env);
    const other = makeHome();
    const busy = { ...other.env, COCKPIT_PORT: String(daemon.port) };
    expect(startDaemon(busy, quietLog().log)).rejects.toThrow();
    const broken = { ...env, COCKPIT_HOME: other.home };
    writeFileSync(join(other.home, "config.json"), '{"bind":');
    expect(startDaemon(broken, quietLog().log)).rejects.toThrow("failed to parse");
    expect(existsSync(lockPath(other.home))).toBe(false);
    writeFileSync(join(other.home, "config.json"), "{}");
    await (await start(other.env)).daemon.stop();
    expect(existsSync(lockPath(home))).toBe(true);
  });

  test.each(["x", "-1", "65536", "1.5"])("COCKPIT_PORT=%s is refused", async (port) => {
    const { env, home } = makeHome();
    expect(startDaemon({ ...env, COCKPIT_PORT: port })).rejects.toThrow("COCKPIT_PORT");
    expect(existsSync(lockPath(home))).toBe(false);
  });
});

test("regression: the daemon answers to its names from the config, and to no others", async () => {
  const { env } = makeHome({ bind: { names: ["My-Mac.example.ts.net"] } });
  const { base } = await start(env);
  const ask = async (host: string) =>
    (await fetch(`${base}/health`, { headers: { Host: host } })).status;
  expect(await ask("my-mac.example.ts.net")).toBe(200);
  expect(await ask("other.example.ts.net")).toBe(403);
});

test("the home folder can be moved, so tests never touch the real one", () => {
  expect(homeFolder({ COCKPIT_HOME: "/x/y/" })).toBe("/x/y");
  expect(homeFolder({})).toBe(join(homedir(), ".cockpit"));
  expect(homeFolder({ COCKPIT_HOME: "" })).toBe(join(homedir(), ".cockpit"));
});

test("without the fake agent, it is the real pi, which has to be installed", async () => {
  const { env, token, cwd } = makeHome();
  const { base } = await start({ ...env, COCKPIT_FAKE_AGENT: undefined });
  const reply = await post(base, token, "/v1/sessions", { agent: "pi", cwd });
  expect(reply).toMatchObject({
    error: { code: "agent_unavailable", message: expect.stringContaining("not installed") },
  });
});

test("the daemon lets commands that only look run by themselves", async () => {
  const { env, token, cwd, home } = makeHome();
  const code = `const data = { sessionId: "n1", steering: [], followUp: [], disposition: "started" };
    const ask = (id, command) => say({
      ...{ type: "extension_ui_request", method: "input", id, title: "cockpit:approval:v1" },
      placeholder: JSON.stringify({ toolCallId: id, toolName: "bash", input: { command } }),
    });
    onCommand((c) => {
      if (c.type === "extension_ui_response") return;
      say({ type: "response", command: c.type, id: c.id, success: true, data });
      if (c.type === "prompt") for (const text of ["ls", "ls | sh"]) ask(text, text);
    });`;
  const agents = { pi: { binary: pretendPi(folders.make(), code) } };
  const repos = { roots: [dirname(cwd)] };
  writeFileSync(join(home, "config.json"), JSON.stringify({ repos, agents }));
  const { base } = await start({ ...env, COCKPIT_FAKE_AGENT: undefined });
  const phone = new Phone(base, token);
  await phone.connect();
  await create(base, token, cwd, "go");
  const asked = () => Object.values(phone.state.approvals).map(({ command }) => command);
  await phone.until(() => asked().length > 0);
  expect(asked()).toEqual(["ls | sh"]);
});

test("a request reaches ntfy once notifications are on, and says nothing about the work", async () => {
  const got = Promise.withResolvers<Record<string, unknown>>();
  const ntfy = Bun.serve({
    port: 0,
    fetch: async (request) => {
      got.resolve((await request.json()) as Record<string, unknown>);
      return new Response("{}");
    },
  });
  const { env, token, cwd } = makeHome({ push: { server: `http://127.0.0.1:${ntfy.port}` } });
  const { daemon, base } = await start(env);
  const settings = await post(base, token, "/v1/settings/notifications", { isOn: true });
  const { id } = await create(base, token, cwd, "run");
  const message = await got.promise;
  expect(message).toEqual({
    ...{ topic: isRecord(settings) && settings.topic, title: "Cockpit", priority: 4 },
    ...{ message: "pi needs your approval", click: message.click },
  });
  expect(message.click).toMatch(/^cockpit:\/\/approval\/a_[\w-]+/);
  expect(JSON.stringify(message)).not.toContain("echo");
  await post(base, token, `/v1/sessions/${id}/stop`, {});
  await daemon.stop();
  await ntfy.stop(true);
}, 15_000);

test("stopping mid-run closes everything, and the phone sees how it ended", async () => {
  const { env, token, cwd } = makeHome();
  const first = await start(env);
  const phone = new Phone(first.base, token);
  await phone.connect();
  const { id } = await create(first.base, token, cwd, "run it");
  await phone.openSession(id);
  await phone.until(() => Object.keys(phone.state.approvals).length > 0);
  const closed = phone.closed();
  await first.daemon.stop();
  await closed;
  expect(phone.state.sessions[id]?.status).toBe("closed");
  expect(Object.values(phone.state.approvals).map((a) => a.status)).toEqual(["cancelled"]);
  const ended = phone.state.itemsBySession[id] ?? [];
  expect(ended.filter((item) => item.status === "streaming")).toEqual([]);
  expect(ended.at(-1)?.notice?.text).toBe("Cockpit restarted during this run.");
  expect(first.messages().slice(-2)).toEqual(["stopping", "stopped"]);

  const second = await start(env);
  const later = new Phone(second.base, token);
  await later.connect();
  await later.openSession(id);
  expect(later.state.itemsBySession[id]).toEqual(ended);
  expect(existsSync(join(cwd, "cockpit-fake.txt"))).toBe(false);
});

describe("reading the config again", () => {
  test("some settings work at once, others need a restart, and a broken file changes nothing", async () => {
    const { env, home, cwd, token } = makeHome();
    const { daemon, base, entries } = await start(env);
    const inside = realpathSync(homedir());
    const write = (text: string) => writeFileSync(join(home, "config.json"), text);
    const tryHome = () => post(base, token, "/v1/sessions", { agent: "pi", cwd: inside });
    expect(await tryHome()).toMatchObject({ error: { code: "bad_request" } });
    write(JSON.stringify({ repos: { roots: [inside] }, bind: { port: 5_000 } }));
    daemon.reload();
    expect(entries.at(-1)).toMatchObject({
      context: { changed: ["bind.port", "repos.roots"], needRestart: ["bind.port"] },
    });
    expect(await tryHome()).toMatchObject({ session: { cwd: inside } });
    write("{");
    daemon.reload();
    expect(entries.at(-1)).toMatchObject({ level: "error" });
    expect(await tryHome()).toMatchObject({ session: { cwd: inside } });
    expect(cwd).not.toBe(inside);
  });

  test("finds every setting that differs", () => {
    const before = { a: 1, b: { c: [1, 2], d: null }, e: 1 };
    expect(changedSettings(before, structuredClone(before))).toEqual([]);
    const after = { a: 2, b: { c: [1, 3], d: { x: 1 } }, f: 1 };
    expect(changedSettings(before, after)).toEqual(["a", "b.c", "b.d", "e", "f"]);
  });
});

describe("signals", () => {
  function fakeHost() {
    const handlers = new Map<string, (value?: unknown) => void>();
    const exits: number[] = [];
    const left = Promise.withResolvers<void>();
    const host = {
      on: (name: string, handler: () => void) => handlers.set(name, handler),
      exit: (code: number) => {
        exits.push(code);
        left.resolve();
      },
    } as unknown as HostProcess;
    const fire = (name: string, value?: unknown) => handlers.get(name)?.(value);
    return { host, fire, exits, left: left.promise };
  }

  test.each(["SIGTERM", "SIGINT"])("%s stops it cleanly", async (name) => {
    const { env, home } = makeHome();
    const { host, fire, exits, left } = fakeHost();
    daemons.push(await runDaemon(env, host, quietLog().log));
    fire(name);
    await left;
    expect(exits).toEqual([0]);
    expect(existsSync(lockPath(home))).toBe(false);
  });

  test("regression: a signal that comes while it starts also ends it cleanly", async () => {
    const { env, home } = makeHome();
    const { host, fire, exits, left } = fakeHost();
    const starting = runDaemon(env, host, quietLog().log);
    fire("SIGHUP");
    fire("SIGTERM");
    daemons.push(await starting);
    await left;
    expect(exits).toEqual([0]);
    expect(existsSync(lockPath(home))).toBe(false);
  });

  test("SIGHUP reads the config, and an unexpected error ends it for a fresh start", async () => {
    const { env } = makeHome();
    const { host, fire, exits } = fakeHost();
    const { log, messages } = capture();
    daemons.push(await runDaemon(env, host, log));
    fire("SIGHUP");
    expect(messages().at(-1)).toBe("read the config again");
    expect(exits).toEqual([]);
    fire("uncaughtException", new Error("oops"));
    fire("unhandledRejection", new Error("oops"));
    expect(exits).toEqual([1, 1]);
    expect(messages().at(-1)).toBe("stopped by an unexpected error");
  });
});

/** The real program, as macOS would start it. Resolves once it is ready. */
async function spawnDaemon(env: Env) {
  const child = Bun.spawn([process.execPath, join(import.meta.dir, "../src/main.ts"), "start"], {
    env: { PATH: process.env.PATH, ...env },
    stderr: "pipe",
  });
  spawned.push(child);
  const decoder = new TextDecoder();
  let text = "";
  for await (const chunk of child.stderr) {
    text += decoder.decode(chunk, { stream: true });
    const port = /"ready","context":\{"port":(\d+)\}/.exec(text)?.[1];
    if (port) return { child, base: `http://127.0.0.1:${port}` };
  }
  throw new Error(`the daemon did not start: ${text}`);
}

test("ten rounds of SIGKILL leave no extra programs and no stuck sessions", async () => {
  const { env, home, cwd, token } = makeHome();
  const prompts = ["slow", "run it", "two", `say ${"word ".repeat(500)}`, "ask me"];
  for (let round = 0; round < 10; round++) {
    const { child, base } = await spawnDaemon(env);
    const phone = new Phone(base, token);
    await phone.connect();
    // Everything from the earlier rounds was cleaned up.
    const sessions = Object.values(phone.state.sessions);
    expect(sessions).toHaveLength(round);
    expect(sessions.filter((s) => s.status !== "closed" || s.pendingApprovalId)).toEqual([]);
    expect(phone.state.approvals).toEqual({});
    for (const { id } of sessions) {
      await phone.openSession(id);
      const items = phone.state.itemsBySession[id] ?? [];
      expect(items.filter((item) => item.status === "streaming")).toEqual([]);
      const notices = items.filter((item) => item.notice?.code === "restarted");
      expect(notices.map((item) => item.notice?.text)).toEqual([
        "Cockpit restarted during this run.",
      ]);
    }

    const { id } = await create(base, token, cwd, prompts[round % prompts.length] ?? "");
    await phone.openSession(id);
    await phone.until(() => {
      const status = phone.state.sessions[id]?.status;
      return status === "running" || status === "needs_you";
    });
    child.kill("SIGKILL");
    await child.exited;
    phone.drop();

    // An agent that outlived the daemon.
    const store = new Store({ path: join(home, "state.db"), log: quietLog().log });
    const agent = Bun.spawn(["sleep", "60"]);
    spawned.push(agent);
    new Children(store, quietLog().log).add(agent.pid);
    store.close();
    const next = await spawnDaemon(env);
    expect(await agent.exited).not.toBe(0);
    next.child.kill("SIGTERM");
    expect(await next.child.exited).toBe(0);
    expect(existsSync(lockPath(home))).toBe(false);
  }
  expect(existsSync(join(cwd, "cockpit-fake.txt"))).toBe(false);
}, 60_000);

test("a closed session goes on when a message arrives", async () => {
  const { env, cwd, token } = makeHome();
  const first = await spawnDaemon(env);
  const { id } = await create(first.base, token, cwd, "slow");
  first.child.kill("SIGKILL");
  await first.child.exited;
  const { base } = await start(env);
  const phone = new Phone(base, token);
  await phone.connect();
  await phone.openSession(id);
  const message = { clientMsgId: "c", text: "say hello again", disposition: "auto" };
  const reply = await post(base, token, `/v1/sessions/${id}/messages`, message);
  expect(reply).toEqual({ status: "sent" });
  await phone.until(() => phone.state.sessions[id]?.lastLine === "hello again");
});

test("a broken config is explained in words", async () => {
  const { env, home } = makeHome();
  writeFileSync(join(home, "config.json"), '{"bind":{"port":"x"}}');
  const main = join(import.meta.dir, "../src/main.ts");
  const child = Bun.spawn([process.execPath, main, "start"], {
    env: { PATH: process.env.PATH, ...env },
    stderr: "pipe",
  });
  expect(await child.exited).toBe(1);
  const shown = await new Response(child.stderr).text();
  expect(shown.trim()).toBe("bind.port must be an integer between 1 and 65535");
  expect(readFileSync(join(home, "config.json"), "utf8")).toContain("x");
});
