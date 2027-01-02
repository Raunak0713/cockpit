// One running pi, and the commands Cockpit sends to it. Spec: PLAN.md M3-01.
import { resolve } from "node:path";
import { isRecord } from "@cockpit/protocol";
import { STATUS_KEY } from "../../extensions/cockpit-gate.ts";
import type { Children } from "../children.ts";
import { ConfigError } from "../config.ts";
import { CockpitError, NotDeliveredError } from "../errors.ts";
import { type ManagedProcess, startProcess } from "../process.ts";
import type { Logger } from "../util/log.ts";

/** From Cockpit's own folder, never from the project: an agent could edit that one. */
export const GATE_FILE = resolve(import.meta.dir, "../../extensions/cockpit-gate.ts");
/** Extensions can be slow to load. */
const READY_MS = 20_000;
const REPLY_MS = 10_000;
/** So many unreadable lines in a row mean that this is not the pi we know. */
const MAX_BAD_LINES = 3;

export type PiRecord = Record<string, unknown>;

/**
 * Everything Cockpit may ask of pi. pi's own `bash` command is left out on purpose, because it runs
 * without passing the approval gate.
 */
export type PiCommand =
  | { type: "prompt"; message: string; streamingBehavior: "steer" | "followUp" }
  | { type: "abort" | "clear_queue" | "get_state" | "get_session_stats" | "get_available_models" }
  | { type: "get_available_thinking_levels" }
  | { type: "set_model"; provider: string; modelId: string }
  | { type: "set_thinking_level"; level: string }
  | { type: "set_session_name"; name: string };

export interface PiOptions {
  binary: string;
  /** What the person added in the config. */
  extraArgs: string[];
  /** What this session needs, such as its id and model. */
  args: string[];
  cwd: string;
  env: Record<string, string>;
  log: Logger;
  children?: Pick<Children, "add" | "remove">;
  onRecord: (record: PiRecord, pi: PiConnection) => void;
  /** pi ended, and nobody asked it to. Only called once it was ready. */
  onLost: (reason: string) => void;
  gateFile?: string;
  readyMs?: number;
  replyMs?: number;
}

/** pi heard the command and said no. */
export class PiRefusedError extends Error {}

const unavailable = (message: string) => new CockpitError("agent_unavailable", message);

/** These would turn off the gate, or break the way Cockpit talks to pi. */
const FORBIDDEN = new Set([
  ...["--no-extensions", "-ne", "--mode", "--print", "-p", "--export", "--list-models", "--"],
  ...["--session", "--session-id", "--no-session", "--continue", "-c", "--resume", "-r", "--fork"],
  ...["--help", "-h", "--version", "-v"],
]);

export function checkExtraArgs(args: string[]): string[] {
  const bad = args.find((arg) => FORBIDDEN.has(arg.split("=")[0] ?? ""));
  if (bad) throw new ConfigError(`agents.pi.extraArgs can't contain ${bad}`);
  return args;
}

/** pi needs the person's keys and PATH. What is Cockpit's own stays here. */
export function piEnv(env: Record<string, string | undefined>): Record<string, string> {
  const given = Object.entries(env).filter(
    (entry): entry is [string, string] =>
      entry[1] !== undefined && !entry[0].startsWith("COCKPIT_"),
  );
  // Looking for updates makes the start slow.
  return { ...Object.fromEntries(given), PI_OFFLINE: "1", PI_SKIP_VERSION_CHECK: "1" };
}

interface Waiting {
  resolve: (data: unknown) => void;
  reject: (error: Error) => void;
}

export class PiConnection {
  private readonly options: PiOptions;
  private readonly waiting = new Map<string, Waiting>();
  private process: ManagedProcess | null = null;
  private count = 0;
  private hasGate = false;
  private isReady = false;
  private isClosing = false;
  private isGone = false;
  /** Why we closed it, if something was wrong. */
  private fault: string | null = null;

  private constructor(options: PiOptions) {
    this.options = options;
  }

  /** Resolves with pi's state once it answers and has the gate. Otherwise nothing is left running. */
  static async open(options: PiOptions): Promise<{ pi: PiConnection; state: unknown }> {
    const pi = new PiConnection(options);
    return { pi, state: await pi.start() };
  }

  get isOpen(): boolean {
    return !this.isGone && !this.isClosing;
  }

  /** Waits for pi's answer, and returns its data. Without a limit if `limitMs` is null. */
  async ask(command: PiCommand, limitMs: number | null = this.replyMs): Promise<unknown> {
    const id = `c${++this.count}`;
    const reply = Promise.withResolvers<unknown>();
    reply.promise.catch(() => undefined);
    this.waiting.set(id, reply);
    const timer =
      limitMs === null
        ? undefined
        : setTimeout(() => reply.reject(new Error(`pi did not answer ${command.type}`)), limitMs);
    try {
      await this.write({ id, ...command });
      return await reply.promise;
    } finally {
      clearTimeout(timer);
      this.waiting.delete(id);
    }
  }

  /** For a record that gets no answer. */
  async write(record: PiRecord): Promise<void> {
    if (!this.process || !this.isOpen) throw new NotDeliveredError("pi is not running");
    await this.process.write(record);
  }

  async close(): Promise<void> {
    this.isClosing = true;
    await this.process?.close();
  }

  private get replyMs(): number {
    return this.options.replyMs ?? REPLY_MS;
  }

  private async start(): Promise<unknown> {
    const { binary, extraArgs, args, gateFile = GATE_FILE, readyMs = READY_MS } = this.options;
    const { cwd, env, log, children } = this.options;
    // The gate comes first, so that no other extension acts before it.
    const fixed = ["--mode", "rpc", "--extension", gateFile];
    try {
      this.process = startProcess({
        name: "pi",
        // Of two values, pi takes the last. So what the session needs wins over the config.
        command: [binary, ...fixed, ...checkExtraArgs(extraArgs), ...args],
        ...{ cwd, env, log, ...(children ? { children } : {}) },
        onRecord: (record) => this.receive(record),
        onBadLines: (count) => this.misread(count),
        onExit: ({ code, signal }) => this.ended(code, signal),
      });
    } catch (error) {
      log.error("could not start pi", { error });
      throw unavailable("pi is not installed, or Cockpit can't find it.");
    }
    try {
      const state = await this.ask({ type: "get_state" }, readyMs);
      if (!this.hasGate) {
        log.error("pi runs without the approval gate");
        throw unavailable("pi started without Cockpit's safety check, so it was closed.");
      }
      this.isReady = true;
      return state;
    } catch (error) {
      const wasGone = this.isGone;
      await this.close();
      if (error instanceof CockpitError) throw error;
      log.error("pi did not get ready", { error });
      if (this.fault) throw unavailable(this.fault);
      throw unavailable(wasGone ? "pi stopped while starting." : "pi did not get ready in time.");
    }
  }

  private receive(record: unknown): void {
    if (!isRecord(record)) return;
    if (record.method === "setStatus" && record.statusKey === STATUS_KEY) this.hasGate = true;
    // First, so that whoever waits for the answer finds everything up to date.
    this.options.onRecord(record, this);
    if (record.type !== "response" || typeof record.id !== "string") return;
    const waiting = this.waiting.get(record.id);
    if (record.success === true) waiting?.resolve(record.data);
    else waiting?.reject(new PiRefusedError(String(record.error ?? "pi refused")));
  }

  private misread(inARow: number): void {
    if (inARow < MAX_BAD_LINES || this.fault) return;
    this.fault = "Cockpit doesn't understand this version of pi.";
    // Not as a wish of ours: whoever uses this pi has to hear that it is gone.
    void this.process?.close();
  }

  private ended(code: number | null, signal: string | null): void {
    this.isGone = true;
    for (const { reject } of this.waiting.values()) reject(new Error("pi ended"));
    if (this.isClosing || !this.isReady) return;
    this.options.onLost(this.fault ?? `pi stopped unexpectedly (${signal ?? `code ${code}`}).`);
  }
}
