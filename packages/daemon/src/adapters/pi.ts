// Runs pi for Cockpit: one process for each open session. Spec: PLAN.md M3-04 and M3-06.
import { homedir } from "node:os";
import {
  type AgentHealth,
  type Approval,
  isRecord,
  type ModelChoice,
  type ResolveApprovalInput,
  type Session,
} from "@cockpit/protocol";
import type { Children } from "../children.ts";
import { type AgentConfig, expandTilde } from "../config.ts";
import { CockpitError, NotDeliveredError } from "../errors.ts";
import type { Logger } from "../util/log.ts";
import { within } from "../util/within.ts";
import { answerFor, isQuestion, isYes, type PiQuestion, readQuestion, refusal } from "./pi-ask.ts";
import {
  type PiCommand,
  PiConnection,
  type PiOptions,
  type PiRecord,
  PiRefusedError,
  piEnv,
} from "./pi-connection.ts";
import { deletePiSession } from "./pi-files.ts";
import { PiMapper, statePatch, usagePatch } from "./pi-map.ts";
import type {
  AdapterSink,
  AgentAdapter,
  AgentEvent,
  AgentPatch,
  AttachedSession,
  AttachInput,
  ConfigurePatch,
  Disposition,
  ModelCatalog,
  NativeSessionRef,
  SendResult,
} from "./types.ts";

/** An extension may ask something before pi takes the message, so this can last for minutes. */
const SEND_MS = 8_000;
const STOP_MS = 5_000;
/** How long a run may take to end when the whole session closes. */
const DETACH_MS = 1_500;
const VERSION_MS = 10_000;
const MISSING = "pi is not installed, or Cockpit can't find it.";

export interface PiAdapterOptions {
  config: AgentConfig;
  env: Record<string, string | undefined>;
  log: Logger;
  children?: Pick<Children, "add" | "remove">;
  /** How much of a tool's output to keep. */
  maxOutput?: number;
  sendMs?: number;
  stopMs?: number;
}

interface Message {
  text: string;
  clientMsgId: string;
  disposition: Disposition;
}

/** pi's own words are for the person, because only pi knows what is wrong. */
const refused = (error: PiRefusedError) =>
  new CockpitError("agent_unavailable", `pi said no: ${error.message.slice(0, 300)}`);

/** pi says 0 for a price that it doesn't know, so 0 alone does not mean free. */
export function readModel(model: PiRecord, levels: string[] = []): ModelChoice {
  const { provider, id, name, cost } = model;
  const { input, output } = isRecord(cost) ? cost : {};
  const isKnown = typeof input === "number" && typeof output === "number" && input + output > 0;
  return {
    ...{ id: `${provider}/${id}`, name: String(name || id), provider: String(provider) },
    ...{ isFree: String(id).endsWith(":free"), levels },
    ...(isKnown ? { price: { input, output } } : {}),
  };
}

/** pi only tells this about the model in use. Nothing is saved, so the person's own default stays. */
async function levelsOf(
  pi: PiConnection,
  { provider, id, reasoning }: PiRecord,
): Promise<string[]> {
  if (reasoning !== true) return [];
  try {
    await pi.ask({ type: "set_model", provider: String(provider), modelId: String(id) });
    const found = await pi.ask({ type: "get_available_thinking_levels" });
    return isRecord(found) && Array.isArray(found.levels)
      ? found.levels.filter((level) => typeof level === "string")
      : [];
  } catch (error) {
    // One model without a login must not hide all the others.
    if (error instanceof PiRefusedError) return [];
    throw error;
  }
}

class PiSession implements AttachedSession {
  nativeId = "";
  private readonly input: AttachInput;
  private readonly sink: AdapterSink;
  private readonly options: PiAdapterOptions;
  private readonly mapper: PiMapper;
  private readonly questions = new Map<string, PiQuestion>();
  /** Messages that pi has not taken or refused yet. */
  private readonly sending = new Set<Promise<unknown>>();
  private settled = Promise.withResolvers<void>();
  private pi: PiConnection | null = null;
  /** Until this is set, nobody could answer a question. */
  private isReady = false;
  private isStopping = false;

  constructor(input: AttachInput, sink: AdapterSink, options: PiAdapterOptions) {
    this.input = input;
    this.sink = sink;
    this.options = options;
    const { sessionId, cwd } = input;
    const { maxOutput } = options;
    this.mapper = new PiMapper({ sessionId, cwd, ...(maxOutput ? { maxOutput } : {}) });
  }

  async open(connect: (options: Partial<PiOptions>) => ReturnType<typeof PiConnection.open>) {
    const { nativeId, model, title, cwd } = this.input;
    // An earlier session keeps the level that it had.
    const fallback = nativeId ? undefined : this.options.config.defaultThinking;
    const thinking = this.input.thinking ?? fallback;
    const { pi, state } = await connect({
      cwd,
      args: [
        ...(nativeId ? ["--session-id", nativeId] : []),
        ...(model ? ["--model", model] : []),
        ...(thinking ? ["--thinking", thinking] : []),
      ],
      onRecord: (record, source) => {
        this.pi = source;
        this.read(record);
      },
      onLost: (reason) => this.lost(reason),
    });
    try {
      const id = isRecord(state) ? state.sessionId : undefined;
      if (typeof id !== "string" || id === "") throw new Error("pi did not name its session");
      this.nativeId = id;
      this.patch(statePatch(state));
      if (!nativeId && title) await pi.ask({ type: "set_session_name", name: title });
      else await this.readUsage();
      this.isReady = true;
    } catch (error) {
      await pi.close();
      throw error;
    }
  }

  async send(message: Message): Promise<SendResult> {
    const { text, clientMsgId, disposition } = message;
    const later = disposition === "follow_up";
    this.mapper.sending({ text, clientMsgId });
    // pi decides whether this starts a run or joins one, so there is nothing to get wrong here.
    const streamingBehavior = later ? "followUp" : "steer";
    const taken = this.ask({ type: "prompt", message: text, streamingBehavior }, null);
    let isLate = false;
    const sent = taken.then(
      (data): SendResult => {
        const how = isRecord(data) ? data.disposition : undefined;
        if (how === "queued") return later ? "queued" : "steered";
        if (how === "handled") {
          this.emit(this.mapper.handled(clientMsgId));
          if (!this.mapper.isRunning) this.status("idle");
        }
        return "started";
      },
      (error: unknown) => {
        this.mapper.forget(clientMsgId);
        const shown = error instanceof PiRefusedError ? refused(error) : error;
        if (isLate && shown instanceof CockpitError) this.status("error", shown.message);
        throw shown;
      },
    );
    this.sending.add(sent);
    sent.catch(() => undefined).finally(() => this.sending.delete(sent));
    if (await within(sent, this.options.sendMs ?? SEND_MS)) return sent;
    isLate = true;
    return "started";
  }

  async stop(): Promise<{ clearedQueue: string[] }> {
    this.isStopping = true;
    this.mapper.isStopping = true;
    const halted = this.halt();
    try {
      if (await within(halted, this.options.stopMs ?? STOP_MS)) {
        return { clearedQueue: await halted };
      }
      halted.catch(() => undefined);
      this.emit(this.mapper.endAll());
      // Whoever called this closes the process now.
      throw new Error("pi did not stop in time");
    } finally {
      this.isStopping = false;
      this.mapper.isStopping = false;
    }
  }

  async resolve(approval: Approval, answer: ResolveApprovalInput): Promise<void> {
    const question = this.questions.get(approval.id);
    if (!question) throw new NotDeliveredError("pi is not waiting for this");
    this.questions.delete(approval.id);
    if (question.callId !== undefined) this.mapper.answered(question.callId, isYes(answer));
    await this.connection().write(answerFor(question, answer));
  }

  async configure({ title, model, thinking }: ConfigurePatch): Promise<void> {
    try {
      if (title) {
        await this.ask({ type: "set_session_name", name: title });
        this.patch({ title });
      }
      if (model) {
        const [provider = "", ...rest] = model.split("/");
        const command = { type: "set_model", provider, modelId: rest.join("/") } as const;
        this.patch(statePatch({ model: await this.ask(command) }));
      }
      if (thinking) {
        await this.ask({ type: "set_thinking_level", level: thinking });
        // pi picks the nearest level that the model knows.
        this.patch(statePatch(await this.ask({ type: "get_state" })));
      }
    } catch (error) {
      throw error instanceof PiRefusedError ? refused(error) : error;
    }
  }

  async clearQueue(): Promise<{ steering: string[]; followUp: string[] }> {
    const data = await this.ask({ type: "clear_queue" });
    const list = (value: unknown) => (Array.isArray(value) ? value.map(String) : []);
    const { steering, followUp } = isRecord(data) ? data : {};
    const queue = { steering: list(steering), followUp: list(followUp) };
    this.mapper.forgetQueued([...queue.steering, ...queue.followUp]);
    return queue;
  }

  async detach(): Promise<void> {
    if (this.mapper.isRunning || this.sending.size > 0) {
      // A command that is running would go on without pi.
      this.isStopping = true;
      this.mapper.isStopping = true;
      await within(
        this.halt().catch(() => undefined),
        DETACH_MS,
      );
    }
    await this.pi?.close();
  }

  /** Ends the run and everything that waits for an answer. */
  private async halt(): Promise<string[]> {
    const late = [...this.sending];
    const cleared = await this.cut();
    if (late.length > 0) {
      // pi may have taken these only after the first try.
      await Promise.allSettled(late);
      cleared.push(...(await this.cut()));
    }
    if (this.mapper.isRunning) await this.settled.promise;
    return cleared;
  }

  private async cut(): Promise<string[]> {
    const queue = this.clearQueue();
    // pi answers this only once it is idle.
    const aborted = this.ask({ type: "abort" }, null);
    for (const question of [...this.questions.values()])
      this.drop(question, "You stopped the run.");
    const [{ steering, followUp }] = await Promise.all([queue, aborted]);
    return [...steering, ...followUp];
  }

  private connection(): PiConnection {
    if (!this.pi) throw new NotDeliveredError("pi is not ready");
    return this.pi;
  }

  private async ask(command: PiCommand, limitMs?: number | null): Promise<unknown> {
    return this.connection().ask(command, limitMs);
  }

  private read(record: PiRecord): void {
    if (isQuestion(record)) {
      this.question(record);
      return;
    }
    const isOver = record.type === "agent_settled";
    if (isOver || record.type === "tool_execution_end") {
      // pi no longer waits for these, for example because the script around them has ended.
      for (const question of [...this.questions.values()]) {
        const isItsOwn = question.callId === record.toolCallId;
        if (isOver || isItsOwn) this.drop(question, "pi no longer needs an answer.");
      }
    }
    this.emit(this.mapper.read(record));
    if (!isOver) return;
    this.settled.resolve();
    this.settled = Promise.withResolvers<void>();
    void this.readUsage();
  }

  private question(record: PiRecord): void {
    const { sessionId, cwd } = this.input;
    let question: PiQuestion | null = null;
    try {
      const canAsk = this.isReady && !this.isStopping;
      question = canAsk ? readQuestion(record, sessionId, cwd) : null;
    } catch (error) {
      this.options.log.error("could not read a question from pi", { sessionId, error });
    }
    if (!question) {
      this.refuse(String(record.id));
      return;
    }
    const { approval, callId, files } = question;
    this.questions.set(approval.id, question);
    if (callId !== undefined) this.emit(this.mapper.asked(callId, approval.id, files));
    this.sink.ask(approval);
  }

  private drop({ id, approval, callId }: PiQuestion, reason: string): void {
    this.questions.delete(approval.id);
    if (callId !== undefined) this.mapper.answered(callId, false);
    this.refuse(id);
    this.sink.withdraw(approval.id, reason);
  }

  private refuse(id: string): void {
    // If this doesn't arrive, pi is gone. Nothing happens then either.
    this.pi?.write(refusal(id)).catch((error: unknown) => {
      this.options.log.warn("could not tell pi no", { sessionId: this.input.sessionId, error });
    });
  }

  private async readUsage(): Promise<void> {
    try {
      this.patch(usagePatch(await this.ask({ type: "get_session_stats" })));
    } catch (error) {
      this.options.log.warn("could not read the usage", { error });
    }
  }

  private lost(reason: string): void {
    this.questions.clear();
    this.emit(this.mapper.endAll());
    this.sink.exited(reason);
  }

  private emit(events: AgentEvent[]): void {
    for (const event of events) this.sink.emit(event);
  }

  private patch(patch: AgentPatch): void {
    if (Object.keys(patch).length === 0) return;
    this.sink.emit({ type: "session_patch", sessionId: this.input.sessionId, patch });
  }

  private status(status: "idle" | "error", error?: string): void {
    const { sessionId } = this.input;
    this.sink.emit({ type: "session_status", sessionId, status, ...(error ? { error } : {}) });
  }
}

export class PiAdapter implements AgentAdapter {
  readonly agent = "pi";
  private readonly options: PiAdapterOptions;
  private readonly env: Record<string, string>;
  private readonly binary: string;
  private readonly open = new Map<PiConnection, () => Promise<void>>();
  private isDown = false;

  constructor(options: PiAdapterOptions) {
    this.options = options;
    this.env = piEnv(options.env);
    this.binary = expandTilde(options.config.binary);
  }

  /** How many pi processes are running. */
  get openSessions(): number {
    return [...this.open.keys()].filter((pi) => pi.isOpen).length;
  }

  async health(): Promise<AgentHealth> {
    const path = this.find();
    if (!path) return { available: false, detail: MISSING };
    const child = Bun.spawn([path, "--version"], {
      ...{ env: this.env, stdin: "ignore", stdout: "pipe", stderr: "ignore" },
      ...{ timeout: VERSION_MS, killSignal: "SIGKILL" },
    });
    const version = (await new Response(child.stdout).text()).trim();
    if ((await child.exited) !== 0 || version === "") {
      return { available: false, path, detail: "pi is installed, but it does not work." };
    }
    return {
      ...{ available: true, version, path, authed: "unknown" },
      capabilities: {
        ...{ steer: true, followUp: true, rename: true, setModel: true, setThinking: true },
        ...{ allowAlways: false, denyMessage: true },
      },
    };
  }

  async models(cwd: string = homedir()): Promise<ModelCatalog> {
    const nothing = () => undefined;
    const args = ["--no-session"];
    const { pi } = await this.connect({ cwd, args, onRecord: nothing, onLost: nothing });
    try {
      const found = await pi.ask({ type: "get_available_models" });
      const list = isRecord(found) && Array.isArray(found.models) ? found.models : [];
      const models: ModelChoice[] = [];
      for (const model of list.filter(isRecord))
        models.push(readModel(model, await levelsOf(pi, model)));
      return { models };
    } finally {
      await pi.close();
    }
  }

  /** Earlier sessions come with PLAN.md M4-03. */
  async history(): Promise<NativeSessionRef[]> {
    return [];
  }

  async attach(input: AttachInput, sink: AdapterSink): Promise<AttachedSession> {
    const session = new PiSession(input, sink, this.options);
    await session.open((options) => this.connect(options, () => session.detach()));
    return session;
  }

  async forget(nativeId: string): Promise<void> {
    const { config, log } = this.options;
    const count = await deletePiSession(nativeId, this.env, config.extraArgs);
    if (count === 0) log.info("pi had saved nothing of a session", { nativeId });
  }

  async shutdown(): Promise<void> {
    this.isDown = true;
    await Promise.all([...this.open.values()].map((close) => close()));
  }

  handoffCommand({ nativeId }: Session): string {
    return `pi --session ${nativeId}`;
  }

  /** Only in the PATH that pi itself will get. */
  private find(): string | null {
    return Bun.which(this.binary, { PATH: this.env.PATH ?? "" });
  }

  private async connect(
    options: Partial<PiOptions>,
    close?: () => Promise<void>,
  ): ReturnType<typeof PiConnection.open> {
    const { config, log, children } = this.options;
    const binary = this.find();
    if (!binary) throw new CockpitError("agent_unavailable", MISSING);
    const opened = await PiConnection.open({
      ...{ binary, extraArgs: config.extraArgs, env: this.env, log },
      ...{ args: [], cwd: homedir(), onRecord: () => undefined, onLost: () => undefined },
      ...(children ? { children } : {}),
      ...options,
    });
    const { pi } = opened;
    for (const old of this.open.keys()) if (!old.isOpen) this.open.delete(old);
    this.open.set(pi, close ?? (() => pi.close()));
    if (this.isDown) {
      await pi.close();
      throw new CockpitError("agent_unavailable", "Cockpit is stopping.");
    }
    return opened;
  }
}
