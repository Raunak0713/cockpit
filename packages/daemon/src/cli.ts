// `cockpitd`: runs the daemon, and looks at a running one from a terminal. Spec: PLAN.md M1-09.
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import {
  type Approval,
  type ApprovalResponse,
  type AuditResponse,
  type DevicesResponse,
  isApiErrorBody,
  isInboxSnapshot,
  isServerFrame,
  newClientMsgId,
  type ResolveApprovalInput,
  type SendMessageRequest,
  type SendMessageResponse,
  type ServerFrame,
  type Session,
  type SessionResponse,
  type TimelineItem,
} from "@cockpit/protocol";
import { loadConfig } from "./config.ts";
import {
  type Env,
  type HostProcess,
  homeFolder,
  lockPath,
  runDaemon,
  STOP_LIMIT_MS,
  tokenPath,
} from "./daemon.ts";
import { type LockOwner, readLock } from "./lock.ts";
import { pairPhone } from "./pair-cli.ts";
import { openSocket } from "./util/socket.ts";
import { banner } from "./version.ts";

const CHECK_MS = 50;

export interface CliIo {
  env: Env;
  out: (line: string) => void;
  err: (line: string) => void;
  /** Asks the person. Without it, `pair` uses the terminal it runs in. */
  ask?: (question: string) => Promise<string>;
  /** Ends `tail`. */
  signal?: AbortSignal;
  /** Where `start` listens for signals. */
  host?: HostProcess;
}

/** Something to tell the person, without a stack trace. */
class CliError extends Error {}
class UsageError extends CliError {}

/**
 * Agents choose much of what we print. Anything invisible is spelled out, so that it can't change
 * what the terminal shows.
 */
export function visible(text: string): string {
  return text
    .replaceAll("\n", "\\n")
    .replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, (c) => `\\u{${c.codePointAt(0)?.toString(16)}}`);
}

class Client {
  constructor(
    readonly base: string,
    readonly token: string,
  ) {}

  async call<T>(method: "GET" | "POST" | "DELETE", path: string, body?: unknown): Promise<T> {
    const response = await fetch(`${this.base}${path}`, {
      method,
      headers: { Authorization: `Bearer ${this.token}` },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    const reply: unknown = text === "" ? undefined : JSON.parse(text);
    if (isApiErrorBody(reply)) throw new CliError(reply.error.message);
    return reply as T;
  }

  async snapshot() {
    const snapshot = await this.call("GET", "/v1/snapshot");
    if (!isInboxSnapshot(snapshot)) throw new CliError("Cockpit sent something unexpected.");
    return snapshot;
  }
}

function findDaemon(env: Env): LockOwner & { port: number } {
  const owner = readLock(lockPath(homeFolder(env)));
  if (!owner) throw new CliError("Cockpit is not running. Start it with: bun run daemon");
  const { port } = owner;
  if (port === undefined) throw new CliError("Cockpit is still starting. Try again in a moment.");
  return { ...owner, port };
}

function connect(env: Env): Client {
  const { port } = findDaemon(env);
  const token = readFileSync(tokenPath(homeFolder(env)), "utf8").trim();
  return new Client(`http://127.0.0.1:${port}`, token);
}

/** What the question is about, in full: the dangerous part could be at the end. */
function describe(approval: Approval): string {
  const files = approval.files?.map((file) => file.path).join(", ");
  const detail = approval.command ?? files ?? approval.options?.join(" / ") ?? approval.message;
  return detail ? `${approval.title}: ${detail}` : approval.title;
}

function describeItem(item: TimelineItem): string | null {
  switch (item.kind) {
    case "user_message":
      return `you: ${item.text ?? ""}`;
    case "assistant_text":
    case "turn_summary":
      return item.text ?? null;
    case "error":
      return `error: ${item.text ?? ""}`;
    case "notice":
      return item.notice ? `notice: ${item.notice.text}` : null;
    case "tool_call":
      return `${item.tool?.title ?? "tool"} -> ${item.tool?.resultPreview?.trim() ?? item.tool?.outcome ?? "done"}`;
    default:
      return null;
  }
}

/** Turns what the daemon sends into lines. Remembers the titles, because most events have only an ID. */
function createPrinter(out: (line: string) => void, sessions: Session[]) {
  const titles = new Map(sessions.map(({ id, title }) => [id, title]));
  const print = (sessionId: string, text: string) =>
    out(visible(`[${titles.get(sessionId) ?? sessionId}] ${text}`));
  const printItem = (item: TimelineItem) => {
    const text = describeItem(item);
    if (text) print(item.sessionId, text);
  };
  const ask = (approval: Approval) => {
    print(approval.sessionId, `needs you: ${describe(approval)}`);
    out(`    bun run cockpitd allow ${visible(approval.id)}`);
  };
  const show = (frame: ServerFrame): void => {
    switch (frame.type) {
      case "session_upsert":
        titles.set(frame.session.id, frame.session.title);
        return;
      case "session_patch":
        if (frame.patch.title) titles.set(frame.sessionId, frame.patch.title);
        return;
      case "session_status":
        print(frame.sessionId, frame.error ? `${frame.status}: ${frame.error}` : frame.status);
        return;
      case "item_start":
        // The others are printed when they are complete.
        if (frame.item.status !== "streaming") printItem(frame.item);
        return;
      case "item_end":
        printItem(frame.item);
        return;
      case "approval_request":
        ask(frame.approval);
        return;
      case "approval_resolved":
        print(frame.sessionId, `answered: ${frame.resolution.decision}`);
        return;
      case "resync":
        out("Some updates were missed.");
    }
  };
  return { ask, show };
}

async function tail({ env, out, signal }: CliIo): Promise<number> {
  const client = connect(env);
  const { seq, sessions, approvals } = await client.snapshot();
  const printer = createPrinter(out, sessions);
  for (const approval of approvals) printer.ask(approval);
  const socket = openSocket(client.base, client.token);
  const ended = new Promise<void>((resolve) => {
    socket.onclose = () => resolve();
  });
  signal?.addEventListener("abort", () => socket.close(), { once: true });
  socket.onmessage = ({ data }) => {
    const frame: unknown = JSON.parse(String(data));
    if (!isServerFrame(frame)) return;
    // Nothing falls between the snapshot and the first event: the daemon replays what came after it.
    if (frame.type === "hello") {
      socket.send(JSON.stringify({ type: "resume", lastSeq: seq }));
      out("Following Cockpit. Press Ctrl+C to end.");
    } else printer.show(frame);
  };
  await ended;
  if (signal?.aborted) return 0;
  throw new CliError("Cockpit has stopped.");
}

async function status({ env, out }: CliIo): Promise<number> {
  const { pid, port } = findDaemon(env);
  const { sessions, approvals, agents } = await connect(env).snapshot();
  out(`${banner()} is running (process ${pid}, port ${port})`);
  out(`${sessions.length} sessions, ${approvals.length} questions waiting`);
  for (const [name, { available, detail }] of Object.entries(agents)) {
    const note = detail ? ` (${detail})` : "";
    out(visible(`${name}: ${available ? "available" : "not available"}${note}`));
  }
  return 0;
}

async function stop({ env, out }: CliIo): Promise<number> {
  const { pid } = findDaemon(env);
  process.kill(pid, "SIGTERM");
  const end = performance.now() + STOP_LIMIT_MS + 1_000;
  while (performance.now() < end) {
    if (!readLock(lockPath(homeFolder(env)))) {
      out("Cockpit has stopped.");
      return 0;
    }
    await Bun.sleep(CHECK_MS);
  }
  throw new CliError(`Cockpit did not stop in time (process ${pid}).`);
}

async function answer(io: CliIo, id: string, input: ResolveApprovalInput): Promise<number> {
  const path = `/v1/approvals/${encodeURIComponent(id)}/resolve`;
  const { approval } = await connect(io.env).call<ApprovalResponse>("POST", path, input);
  io.out(visible(`${input.decision}: ${describe(approval)}`));
  return 0;
}

async function askInTerminal(question: string): Promise<string> {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await terminal.question(question);
  } finally {
    terminal.close();
  }
}

async function pair({ env, out, ask }: CliIo): Promise<number> {
  const client = connect(env);
  const [name] = loadConfig({ configPath: join(homeFolder(env), "config.json") }).bind.names;
  if (!name) {
    throw new CliError(
      'Your phone has no address for this Mac yet. Add its Tailscale name to "bind.names" in the config, then start Cockpit again.',
    );
  }
  if (!ask && !process.stdin.isTTY) throw new CliError("Pairing needs a person at a terminal.");
  return pairPhone(`https://${name.toLowerCase()}`, {
    ...{ out, visible, ask: ask ?? askInTerminal },
    call: (method, path, body) => client.call(method, path, body),
  });
}

/** In this Mac's time, such as `2027-01-02 09:30`. */
const localTime = (at: number): string =>
  new Date(at).toLocaleString("sv-SE", { dateStyle: "short", timeStyle: "short" });

async function devices({ env, out }: CliIo, [action = "list", id, ...rest]: string[]) {
  const isList = action === "list" && id === undefined;
  const isRemove = action === "remove" && id !== undefined && rest.length === 0;
  if (!isList && !isRemove) throw new UsageError("Usage: cockpitd devices [remove <id>]");
  const client = connect(env);
  const phones = (await client.call<DevicesResponse>("GET", "/v1/devices")).devices;
  if (isRemove) {
    const phone = phones.find((one) => one.id === id);
    if (!phone) throw new CliError("No paired phone has that ID. See: bun run cockpitd devices");
    await client.call("DELETE", `/v1/devices/${encodeURIComponent(phone.id)}`);
    out(visible(`Removed "${phone.name}". It has to pair again to come back.`));
    return 0;
  }
  if (phones.length === 0) out("No phones are paired.");
  for (const { id, name, createdAt, lastSeenAt } of phones) {
    const seen = lastSeenAt === undefined ? "never used" : `last used ${localTime(lastSeenAt)}`;
    out(visible(`${id}  ${name}  paired ${localTime(createdAt)}, ${seen}`));
  }
  return 0;
}

interface Command {
  usage: string;
  help: string;
  /** How many words must follow the command. */
  needs: number;
  /** Returns the exit code, or null to keep running. */
  run: (io: CliIo, args: string[]) => number | null | Promise<number | null>;
}

const COMMANDS: Record<string, Command> = {
  start: {
    ...{ usage: "start", help: "Run the daemon in this terminal", needs: 0 },
    run: async ({ env, host }) => {
      await runDaemon(env, host);
      return null;
    },
  },
  status: { usage: "status", help: "Show whether it runs", needs: 0, run: status },
  stop: { usage: "stop", help: "Stop the daemon", needs: 0, run: stop },
  sessions: {
    ...{ usage: "sessions", help: "List all sessions", needs: 0 },
    run: async ({ env, out }) => {
      const { sessions } = await connect(env).snapshot();
      if (sessions.length === 0) out("No sessions yet.");
      for (const { id, status, agent, title } of sessions) {
        out(visible(`${id}  ${status}  ${agent}  ${title}`));
      }
      return 0;
    },
  },
  new: {
    ...{ usage: "new <agent> <folder> [prompt]", help: "Start a session", needs: 2 },
    run: async ({ env, out }, [agent, folder = "", ...words]) => {
      const prompt = words.length > 0 ? { prompt: words.join(" ") } : {};
      const input = { agent, cwd: resolve(folder), ...prompt };
      const { session } = await connect(env).call<SessionResponse>("POST", "/v1/sessions", input);
      out(visible(`${session.id}  ${session.status}  ${session.title}`));
      return 0;
    },
  },
  send: {
    ...{ usage: "send <session> <text>", help: "Send a message", needs: 2 },
    run: async ({ env, out }, [id = "", ...words]) => {
      const message: SendMessageRequest = {
        ...{ clientMsgId: newClientMsgId(), text: words.join(" "), disposition: "auto" },
      };
      const path = `/v1/sessions/${encodeURIComponent(id)}/messages`;
      const reply = await connect(env).call<SendMessageResponse>("POST", path, message);
      out(reply.status === "sent" ? "Sent." : "It may have been sent. Check before you try again.");
      return 0;
    },
  },
  allow: {
    ...{ usage: "allow <approval>", help: "Say yes (fake agent only)", needs: 1 },
    run: (io, [id = ""]) => answer(io, id, { decision: "allow_once" }),
  },
  deny: {
    ...{ usage: "deny <approval> [reason]", help: "Say no (fake agent only)", needs: 1 },
    run: (io, [id = "", ...words]) =>
      answer(
        ...[io, id],
        words.length > 0
          ? { decision: "deny_with_message", message: words.join(" ") }
          : { decision: "deny" },
      ),
  },
  pair: { usage: "pair", help: "Connect a phone", needs: 0, run: pair },
  devices: {
    ...{ usage: "devices [remove <id>]", help: "List paired phones, or remove one", needs: 0 },
    run: devices,
  },
  tail: { usage: "tail", help: "Follow what happens", needs: 0, run: tail },
  audit: {
    ...{ usage: "audit [count]", help: "Show the latest decisions", needs: 0 },
    run: async ({ env, out }, [count = "20"]) => {
      const path = `/v1/audit?limit=${encodeURIComponent(count)}`;
      const { entries } = await connect(env).call<AuditResponse>("GET", path);
      for (const { at, action, deviceId, detail } of entries) {
        const who = deviceId ? ` by ${deviceId}` : "";
        out(visible(`${new Date(at).toISOString()}  ${action}${who}  ${detail ?? ""}`));
      }
      return 0;
    },
  },
  version: {
    ...{ usage: "version", help: "Show the version", needs: 0 },
    run: ({ out }) => {
      out(banner());
      return 0;
    },
  },
};

function help(): string[] {
  const all = Object.values(COMMANDS);
  const width = Math.max(...all.map(({ usage }) => usage.length));
  return [
    "Usage: cockpitd <command>",
    "",
    ...all.map((c) => `  ${c.usage.padEnd(width)}  ${c.help}`),
  ];
}

/** Returns the exit code, or null if the daemon runs from now on. */
export async function runCli(args: string[], io: CliIo): Promise<number | null> {
  const [name = "help", ...rest] = args;
  if (["help", "--help", "-h"].includes(name)) {
    help().forEach(io.out);
    return 0;
  }
  const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
  try {
    if (!command) throw new UsageError(help().join("\n"));
    if (rest.length < command.needs) throw new UsageError(`Usage: cockpitd ${command.usage}`);
    return await command.run(io, rest);
  } catch (error) {
    io.err(error instanceof Error ? error.message : String(error));
    return error instanceof UsageError ? 2 : 1;
  }
}
