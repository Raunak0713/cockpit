// Starts and stops the whole daemon, in the right order. Spec: PLAN.md M1-08.
import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir, hostname } from "node:os";
import { join, resolve } from "node:path";
import { createRegistry } from "./adapters/registry.ts";
import { ApprovalManager, whyAllowed } from "./approvals.ts";
import { makeLocalLogin } from "./auth.ts";
import { Children } from "./children.ts";
import { ConfigError, ConfigStore, type DaemonConfig } from "./config.ts";
import { Hub, withTimer } from "./hub.ts";
import { takeLock } from "./lock.ts";
import { Notifier } from "./notify.ts";
import { Push } from "./push.ts";
import { startServer } from "./server.ts";
import { SessionManager } from "./sessions.ts";
import { Store } from "./store.ts";
import { createLogger, type Logger } from "./util/log.ts";
import { within } from "./util/within.ts";
import { DAEMON_VERSION } from "./version.ts";

const DAY_MS = 24 * 60 * 60 * 1_000;
/** Together with the server's own limit, these stay below the 10 seconds that a stop may take. */
const AGENTS_MS = 6_000;
const ADAPTERS_MS = 1_000;
export const STOP_LIMIT_MS = 10_000;

/** Settings that a reload applies. All others need a restart. */
const LIVE = ["repos.roots", "idleDetachMinutes", "limits.maxAttachedSessions"];

export type Env = Record<string, string | undefined>;

export interface Daemon {
  port: number;
  /** Reads the config again. Keeps the old one if the new one is broken. */
  reload: () => void;
  /** Safe to call more than once. */
  stop: () => Promise<void>;
}

/** Everything that belongs to one daemon is in this folder. */
export function homeFolder(env: Env): string {
  return resolve(env.COCKPIT_HOME || join(homedir(), ".cockpit"));
}

export const lockPath = (home: string): string => join(home, "daemon.lock");

/** The login of the command line tool. */
export const tokenPath = (home: string): string => join(home, "admin.token");

/** Written beside it first, so that the file is never there half done or readable by others. */
function saveToken(path: string, token: string): void {
  const draft = `${path}.new`;
  rmSync(draft, { force: true });
  writeFileSync(draft, `${token}\n`, { mode: 0o600 });
  renameSync(draft, path);
}

/** `COCKPIT_PORT` wins over the config. 0 picks a free port. */
function portFrom(env: Env, config: DaemonConfig): number {
  const text = env.COCKPIT_PORT;
  if (!text) return config.bind.port;
  const port = Number(text);
  if (!/^\d+$/.test(text) || port > 65_535) throw new ConfigError("COCKPIT_PORT must be a port");
  return port;
}

/** The fake agent may also play in /tmp, so that trying it out needs no config. */
const rootsFrom = (env: Env, config: DaemonConfig): string[] =>
  env.COCKPIT_FAKE_AGENT === "1" ? [...config.repos.roots, "/tmp"] : config.repos.roots;

/** The paths of all settings that differ, such as `bind.port`. */
export function changedSettings(before: unknown, after: unknown, path = ""): string[] {
  const isGroup = (v: unknown): v is Record<string, unknown> =>
    typeof v === "object" && v !== null && !Array.isArray(v);
  if (!isGroup(before) || !isGroup(after)) {
    return JSON.stringify(before) === JSON.stringify(after) ? [] : [path];
  }
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...keys].flatMap((key) =>
    changedSettings(before[key], after[key], path === "" ? key : `${path}.${key}`),
  );
}

/** Throws, and leaves nothing running, if any step fails. */
export async function startDaemon(env: Env, logger?: Logger): Promise<Daemon> {
  const home = homeFolder(env);
  const configs = new ConfigStore({ configPath: join(home, "config.json") });
  const config = configs.current;
  const wantedPort = portFrom(env, config);
  const log = logger ?? createLogger({ level: config.log.level });
  mkdirSync(home, { recursive: true, mode: 0o700 });

  const undo: Array<() => unknown> = [];
  try {
    const lock = takeLock(lockPath(home));
    undo.push(lock.release);
    const store = new Store({ path: join(home, "state.db"), log });
    undo.push(() => store.close());
    store.cleanUp(Date.now());
    const children = new Children(store, log);
    await children.stopLeftovers();

    const hub = new Hub({ store, log, ringSize: config.limits.ringEvents });
    const adapters = createRegistry(env, log, {
      ...{ config: config.agents.pi, children, maxOutput: config.limits.maxOutputBytes },
    });
    const approvals: ApprovalManager = new ApprovalManager({
      ...{ hub, store, log },
      deliver: (approval, answer) => sessions.deliver(approval, answer),
      allows: whyAllowed,
    });
    const sessions: SessionManager = new SessionManager({
      ...{ hub, approvals, adapters, log },
      roots: rootsFrom(env, config),
      maxAttached: config.limits.maxAttachedSessions,
      idleDetachMinutes: config.idleDetachMinutes,
    });
    undo.push(() => sessions.shutdown());
    sessions.recover();
    const push = new Push({ store, server: config.push.server });
    const notifier = new Notifier({
      ...{ hub, log },
      send: (message) => push.send(message),
      wants: (_news, agent) => push.isOn && !config.push.perAgentMute.includes(agent),
    });
    undo.push(() => notifier.stop());
    hub.emit({ type: "daemon_status", connected: true, agents: await adapters.health() });

    const local = makeLocalLogin(Date.now());
    const server = startServer({
      ...{ hub, store, sessions, approvals, push, log, port: wantedPort },
      hosts: config.bind.hosts,
      names: config.bind.names,
      allowPlainHttp: config.security.allowPlainHttp,
      name: hostname().replace(/\.local$/, ""),
      version: DAEMON_VERSION,
      localLogin: local.login,
      pairingSeconds: config.pairing.ttlSeconds,
    });
    undo.push(() => server.stop());
    const removeToken = () => rmSync(tokenPath(home), { force: true });
    undo.push(removeToken);
    saveToken(tokenPath(home), local.token);
    lock.publish(server.port);
    log.info("ready", { port: server.port });

    let cancelCleanUp: () => void;
    const planCleanUp = () =>
      withTimer(() => {
        try {
          store.cleanUp(Date.now());
        } catch (error) {
          log.error("could not clean up the database", { error });
        }
        cancelCleanUp = planCleanUp();
      }, DAY_MS);
    cancelCleanUp = planCleanUp();

    const shutDown = async (): Promise<void> => {
      log.info("stopping");
      cancelCleanUp();
      server.pause();
      // What ends from here on was ended by the stop.
      notifier.stop();
      try {
        // Phones stay connected until the end, so they see how each run ended.
        if (!(await within(sessions.shutdown(), AGENTS_MS))) log.error("an agent did not close");
        approvals.stop();
        await within(adapters.shutdown(), ADAPTERS_MS);
        hub.close();
        await server.stop();
        store.close();
      } finally {
        removeToken();
        lock.release();
      }
      log.info("stopped");
    };
    let stopping: Promise<void> | undefined;
    const stop = () => {
      stopping ??= shutDown();
      return stopping;
    };

    const reload = (): void => {
      const before = configs.current;
      let next: DaemonConfig;
      try {
        next = configs.reload();
      } catch (error) {
        log.error("the config is broken, so the old one stays", { error });
        return;
      }
      sessions.configure({
        roots: rootsFrom(env, next),
        maxAttached: next.limits.maxAttachedSessions,
        idleDetachMinutes: next.idleDetachMinutes,
      });
      const changed = changedSettings(before, next);
      const needRestart = changed.filter((path) => !LIVE.includes(path));
      log.info("read the config again", { changed, needRestart });
    };
    return { port: server.port, reload, stop };
  } catch (error) {
    for (const step of undo.reverse()) await step();
    throw error;
  }
}

export type HostProcess = Pick<NodeJS.Process, "on" | "exit">;

/** Runs the daemon until it is told to stop. macOS starts it again after a crash. */
export async function runDaemon(
  env: Env,
  host: HostProcess = process,
  log?: Logger,
): Promise<Daemon> {
  const errors = log ?? createLogger();
  const crash = (error: unknown): void => {
    errors.error("stopped by an unexpected error", { error });
    host.exit(1);
  };
  host.on("uncaughtException", crash);
  host.on("unhandledRejection", crash);

  // Before the start: until there is a handler, a signal ends the program without cleaning up.
  let daemon: Daemon | undefined;
  const ready = Promise.withResolvers<Daemon>();
  const stop = async (): Promise<void> => {
    const stopped = ready.promise.then((started) => started.stop());
    host.exit((await within(stopped, STOP_LIMIT_MS)) ? 0 : 1);
  };
  host.on("SIGTERM", () => void stop());
  host.on("SIGINT", () => void stop());
  // While it starts, the config was read a moment ago.
  host.on("SIGHUP", () => daemon?.reload());

  daemon = await startDaemon(env, log);
  ready.resolve(daemon);
  return daemon;
}
