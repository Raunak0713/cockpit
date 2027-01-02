// A stand-in agent for development and tests. The first word of a prompt picks what it does.
// It shows up as pi, and only when COCKPIT_FAKE_AGENT=1. Spec: PLAN.md M1-05.
import { appendFile } from "node:fs/promises";
import { join } from "node:path";
import {
  type AgentHealth,
  type Approval,
  newApprovalId,
  newItemId,
  type ResolveApprovalInput,
  randomId,
  type Session,
  type TimelineItem,
} from "@cockpit/protocol";
import { NotDeliveredError } from "../errors.ts";
import type {
  AdapterSink,
  AgentAdapter,
  AgentPatch,
  AttachedSession,
  AttachInput,
  ConfigurePatch,
  Disposition,
  ModelCatalog,
  NativeSessionRef,
  SendResult,
} from "./types.ts";

export const FAKE_TITLE = "FAKE ";
/** `run` adds a line to this file, so a test can see on disk whether it was allowed. */
export const FAKE_MARKER = "cockpit-fake.txt";
export const LONG_ITEMS = 500;

const MODELS: ModelCatalog = {
  models: [
    { id: "fake-small", name: "Fake Small", provider: "fake", isFree: true, levels: [] },
    {
      id: "fake-large",
      name: "Fake Large",
      provider: "fake",
      isFree: true,
      levels: ["off", "high"],
    },
  ],
};

export interface FakeOptions {
  /** The time between two words. */
  stepMs?: number;
  /** How long `slow` works, unless it is stopped. */
  slowMs?: number;
}

interface Message {
  text: string;
  clientMsgId: string;
}

type ItemInput = Omit<TimelineItem, "id" | "sessionId" | "seq" | "createdAt">;
type ApprovalInput = Partial<Approval> & Pick<Approval, "kind" | "title">;

/** `ask text`, `ask note` and `ask several`. Any other `ask` is a choice. */
const QUESTIONS: Record<string, ApprovalInput | undefined> = {
  text: { kind: "input", title: "What should the branch be called?", placeholder: "new-greeting" },
  note: { kind: "editor", title: "Edit the commit message", prefill: "Say hello\n\nNot hi." },
  several: {
    ...{ kind: "question", title: "Plan the lunch" },
    questions: [
      {
        ...{ id: "food", header: "Food", question: "What do you want to eat?", allowOther: true },
        options: [
          { label: "Pizza", description: "Takes half an hour" },
          { label: "Salad", description: "Ready now" },
        ],
      },
      {
        ...{ id: "extras", header: "Extras", question: "Anything with it?", multiSelect: true },
        options: [{ label: "Water" }, { label: "Coffee" }, { label: "Cake" }],
      },
    ],
  },
};

/** The person stopped the run. */
class Stopped extends Error {}
/** The `fail` scenario: the run ends with an error, but the agent lives on. */
class RunFailed extends Error {}
/** The `crash` scenario: the whole agent goes. */
class Crashed extends Error {}

class FakeSession implements AttachedSession {
  readonly nativeId: string;
  private readonly input: AttachInput;
  private readonly sink: AdapterSink;
  private readonly options: Required<FakeOptions>;
  private alive = true;
  /** Set while a run is going. */
  private run: { stop: AbortController; finished: Promise<void> } | null = null;
  private steering: Message[] = [];
  private followUp: Message[] = [];
  private readonly asked = new Map<string, (answer: ResolveApprovalInput) => void>();
  private readonly openItems = new Map<string, TimelineItem>();

  constructor(
    input: AttachInput,
    sink: AdapterSink,
    options: Required<FakeOptions>,
    private readonly onGone: (session: FakeSession) => void,
  ) {
    this.input = input;
    this.sink = sink;
    this.options = options;
    this.nativeId = input.nativeId ?? `fake-${randomId()}`;
    const title = input.title.startsWith(FAKE_TITLE) ? input.title : `${FAKE_TITLE}${input.title}`;
    this.patch({ title, model: input.model ?? "fake-small" });
  }

  async send(input: Message & { disposition: Disposition }): Promise<SendResult> {
    if (!this.alive) throw new NotDeliveredError("the fake agent is gone");
    const message = { text: input.text, clientMsgId: input.clientMsgId };
    if (this.run) {
      const later = input.disposition === "follow_up";
      (later ? this.followUp : this.steering).push(message);
      this.reportQueue();
      return later ? "queued" : "steered";
    }
    const stop = new AbortController();
    this.status("running");
    this.run = { stop, finished: this.work(message, stop.signal) };
    return "started";
  }

  async stop(): Promise<{ clearedQueue: string[] }> {
    const { steering, followUp } = await this.clearQueue();
    this.run?.stop.abort();
    await this.run?.finished;
    return { clearedQueue: [...steering, ...followUp] };
  }

  async resolve(approval: Approval, answer: ResolveApprovalInput): Promise<void> {
    const settle = this.asked.get(approval.id);
    if (!settle) throw new NotDeliveredError("the fake agent is not waiting for this");
    settle(answer);
  }

  async configure(patch: ConfigurePatch): Promise<void> {
    const { approvalMode: _mode, ...rest } = patch;
    this.patch(rest);
  }

  async clearQueue(): Promise<{ steering: string[]; followUp: string[] }> {
    const texts = (messages: Message[]) => messages.map((message) => message.text);
    const queue = { steering: texts(this.steering), followUp: texts(this.followUp) };
    if (this.steering.length + this.followUp.length > 0) {
      this.steering = [];
      this.followUp = [];
      this.reportQueue();
    }
    return queue;
  }

  async detach(): Promise<void> {
    await this.stop();
    this.alive = false;
    this.onGone(this);
  }

  /** One run: the first message, then everything that was queued meanwhile. */
  private async work(first: Message, signal: AbortSignal): Promise<void> {
    let error: unknown;
    try {
      // Let `send` return before anything happens, as a real agent does.
      await this.wait(0, signal);
      for (let next: Message | undefined = first; next; next = this.nextMessage()) {
        this.echo(next);
        await this.perform(next.text, signal);
      }
    } catch (reason) {
      error = reason;
    }
    this.endOpenItems(error instanceof Stopped);
    this.run = null;
    if (error instanceof Crashed) {
      this.alive = false;
      this.onGone(this);
      this.sink.exited(error.message);
      return;
    }
    if (error && !(error instanceof Stopped)) {
      const text = error instanceof Error ? error.message : String(error);
      this.item({ kind: "error", status: "error", text });
      this.status("error", text);
      return;
    }
    const text = error ? "Stopped" : "Done";
    this.item({ kind: "turn_summary", status: "done", text });
    this.status("idle");
  }

  private async perform(prompt: string, signal: AbortSignal): Promise<void> {
    const [scenario = "", ...words] = prompt.trim().split(/\s+/);
    const rest = words.join(" ");
    switch (scenario.toLowerCase()) {
      case "think":
        await this.stream("thinking", "Let me think about that.", signal);
        return this.stream("assistant_text", rest || "I thought about it.", signal);
      case "run":
        return this.command("the command", signal);
      case "risky":
        return this.pretend("rm -rf build", signal);
      case "two":
        return this.both(this.command("the first", signal), this.command("the second", signal));
      case "edit":
        return this.edit(words.includes("more"), signal);
      case "ask":
        return this.question(words[0] ?? "", signal);
      case "slow":
        return this.slow(signal);
      case "long":
        return this.long(signal);
      case "crash":
        this.item({ kind: "assistant_text", status: "streaming", text: "About to cr" });
        await this.step(signal);
        throw new Crashed("The fake agent crashed.");
      case "fail":
        await this.stream("assistant_text", "This will not work.", signal);
        throw new RunFailed("The fake model refused.");
      default: {
        const text = scenario.toLowerCase() === "say" ? rest : prompt;
        return this.stream("assistant_text", text || "Hello from the fake agent.", signal);
      }
    }
  }

  /** Waits for both, even if one fails, so that nothing happens after the run is over. */
  private async both(...work: Array<Promise<void>>): Promise<void> {
    for (const result of await Promise.allSettled(work)) {
      if (result.status === "rejected") throw result.reason;
    }
  }

  private async command(name: string, signal: AbortSignal): Promise<void> {
    const command = `echo ${name} >> ${FAKE_MARKER}`;
    const tool = { callId: randomId(), name: "bash", title: command };
    const approval = { kind: "command", title: "Run a command", command } as const;
    await this.gated(tool, approval, signal, async () => {
      await appendFile(join(this.input.cwd, FAKE_MARKER), `${name}\n`);
      return { tool: { ...tool, resultPreview: `${name}\n` } };
    });
  }

  /** Asks for something dangerous, and never does it. */
  private async pretend(command: string, signal: AbortSignal): Promise<void> {
    const tool = { callId: randomId(), name: "bash", title: command };
    const approval = { kind: "command", title: "Delete the build folder", command } as const;
    await this.gated(tool, approval, signal, async () => ({
      tool: { ...tool, resultPreview: "Deleted (not really: this is the fake agent)" },
    }));
  }

  private async edit(isLong: boolean, signal: AbortSignal): Promise<void> {
    const path = "hello.ts";
    const tool = { callId: randomId(), name: "edit", title: path };
    const counts = { path, additions: 1, deletions: 1 };
    const patch = '@@ -1 +1 @@\n-console.log("hi");\n+console.log("hello");\n';
    const added = Array.from({ length: 250 }, (_, n) => `+  "greeting ${n + 1}",\n`).join("");
    const more = `@@ -3,2 +3,252 @@\n export const all = [\n${added} ];\n`;
    const second = { path: "src/greetings.ts", additions: 250, deletions: 0, diff: more };
    const files = [{ ...counts, diff: patch }, ...(isLong ? [second] : [])];
    const approval = { kind: "file_change", title: `Edit ${path}`, files } as const;
    await this.gated(tool, approval, signal, async () => {
      this.item({
        kind: "diff",
        status: "done",
        diff: {
          files: [
            {
              ...counts,
              hunks: [
                {
                  ...{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1 },
                  lines: [
                    { type: "del", text: 'console.log("hi");' },
                    { type: "add", text: 'console.log("hello");' },
                  ],
                },
              ],
            },
          ],
          additions: 1,
          deletions: 1,
        },
      });
      return { tool: { ...tool, resultPreview: "Edited (not really: this is the fake agent)" } };
    });
  }

  /** A tool card that waits for a yes. Only after that does `work` happen. */
  private async gated(
    tool: NonNullable<TimelineItem["tool"]>,
    question: ApprovalInput,
    signal: AbortSignal,
    work: () => Promise<Partial<TimelineItem>>,
  ): Promise<void> {
    const approvalId = newApprovalId();
    // The link to an open approval is what makes the card say "waiting".
    const card = this.item({ kind: "tool_call", status: "streaming", tool, approvalId });
    const answer = await this.ask(approvalId, question, signal);
    if (answer.decision !== "allow_once" && answer.decision !== "allow_always") {
      this.end(card, { tool: { ...tool, resultPreview: "Denied", outcome: "denied" } });
      const why = answer.message ? ` You said: ${answer.message}` : "";
      return this.stream("assistant_text", `I did not do it.${why}`, signal);
    }
    await this.step(signal);
    const durationMs = this.options.stepMs;
    try {
      this.end(card, { ...(await work()), durationMs });
    } catch (error) {
      const resultPreview = error instanceof Error ? error.message : String(error);
      const failed = { ...tool, resultPreview, isError: true };
      this.end(card, { tool: failed, status: "error", durationMs });
      return this.stream("assistant_text", "That did not work.", signal);
    }
    await this.stream("assistant_text", "That worked.", signal);
  }

  private async question(what: string, signal: AbortSignal): Promise<void> {
    const question = QUESTIONS[what.toLowerCase()];
    if (question) {
      const { value, answers } = await this.ask(newApprovalId(), question, signal);
      const given = value === undefined ? Object.values(answers ?? {}) : [[value]];
      const said = given.map((each) => each.join(" and ")).join(", then ");
      const text = given.length > 0 ? `You said ${said}.` : "You did not answer.";
      return this.stream("assistant_text", text, signal);
    }
    const options = ["red", "green", "blue"];
    const asked = { kind: "select", title: "Which colour?", options } as const;
    const answer = await this.ask(newApprovalId(), asked, signal);
    const text =
      answer.value === undefined ? "You did not pick one." : `You picked ${answer.value}.`;
    await this.stream("assistant_text", text, signal);
  }

  private async slow(signal: AbortSignal): Promise<void> {
    const tool = { callId: randomId(), name: "bash", title: "sleep" };
    const card = this.item({ kind: "tool_call", status: "streaming", tool });
    await this.wait(this.options.slowMs, signal);
    this.end(card, { durationMs: this.options.slowMs });
  }

  private async long(signal: AbortSignal): Promise<void> {
    for (let i = 1; i <= LONG_ITEMS; i++) {
      this.item({ kind: "assistant_text", status: "done", text: `Item ${i}` });
      if (i % 50 === 0) await this.step(signal);
    }
  }

  private async stream(
    kind: "assistant_text" | "thinking",
    text: string,
    signal: AbortSignal,
  ): Promise<void> {
    const card = this.item({ kind, status: "streaming", text: "" });
    const channel = kind === "thinking" ? "thinking" : "text";
    for (const delta of text.split(/(?<=\s)/)) {
      await this.step(signal);
      const { sessionId, id: itemId } = card;
      this.sink.emit({ type: "item_delta", sessionId, itemId, channel, delta });
      const now = this.openItems.get(itemId) ?? card;
      this.openItems.set(itemId, { ...now, text: `${now.text}${delta}` });
    }
    this.end(card, { text });
  }

  /** A moment of work. Messages that steer the run arrive here. */
  private async step(signal: AbortSignal): Promise<void> {
    await this.wait(this.options.stepMs, signal);
    const arrived = this.steering.splice(0);
    if (arrived.length === 0) return;
    for (const message of arrived) this.echo(message);
    this.reportQueue();
  }

  private wait(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      const stopped = () => {
        clearTimeout(timer);
        reject(new Stopped());
      };
      const timer = setTimeout(() => {
        signal.removeEventListener("abort", stopped);
        resolve();
      }, ms);
      if (signal.aborted) stopped();
      else signal.addEventListener("abort", stopped, { once: true });
    });
  }

  private ask(
    id: string,
    question: ApprovalInput,
    signal: AbortSignal,
  ): Promise<ResolveApprovalInput> {
    const { sessionId, cwd } = this.input;
    return new Promise((resolve, reject) => {
      const stopped = () => {
        this.asked.delete(id);
        this.sink.withdraw(id, "The run was stopped.");
        reject(new Stopped());
      };
      this.asked.set(id, (answer) => {
        this.asked.delete(id);
        signal.removeEventListener("abort", stopped);
        resolve(answer);
      });
      signal.addEventListener("abort", stopped, { once: true });
      const base = { agent: "pi", createdAt: Date.now(), status: "pending" } as const;
      this.sink.ask({ ...base, risk: [], id, sessionId, cwd, ...question });
    });
  }

  private nextMessage(): Message | undefined {
    const next = this.steering.shift() ?? this.followUp.shift();
    if (next) this.reportQueue();
    return next;
  }

  private echo({ text, clientMsgId }: Message): void {
    this.item({ kind: "user_message", status: "done", text, clientMsgId });
  }

  private item(input: ItemInput): TimelineItem {
    const { sessionId } = this.input;
    const item = { ...input, id: newItemId(), sessionId, createdAt: Date.now() };
    this.sink.emit({ type: "item_start", item });
    const known = { ...item, seq: 0 };
    if (input.status === "streaming") this.openItems.set(item.id, known);
    return known;
  }

  private end(item: TimelineItem, last: Partial<TimelineItem> = {}): void {
    this.openItems.delete(item.id);
    const { seq: _seq, ...done } = { ...item, status: "done" as const, ...last };
    this.sink.emit({
      type: "item_end",
      sessionId: item.sessionId,
      itemId: item.id,
      item: done,
    });
  }

  private endOpenItems(isStopped: boolean): void {
    for (const item of [...this.openItems.values()]) {
      const tool =
        isStopped && item.tool ? { ...item.tool, outcome: "stopped" as const } : item.tool;
      this.end(item, { status: "error", tool });
    }
  }

  private status(status: "running" | "idle" | "error", error?: string): void {
    const { sessionId } = this.input;
    const extra = error === undefined ? {} : { error };
    this.sink.emit({ type: "session_status", sessionId, status, ...extra });
  }

  private patch(patch: AgentPatch): void {
    this.sink.emit({ type: "session_patch", sessionId: this.input.sessionId, patch });
  }

  private reportQueue(): void {
    const steering = this.steering.map((message) => message.text);
    const followUp = this.followUp.map((message) => message.text);
    const empty = steering.length + followUp.length === 0;
    this.patch({ queue: empty ? null : { steering, followUp } });
  }
}

export class FakeAdapter implements AgentAdapter {
  readonly agent = "pi";
  readonly isFake: boolean = true;
  private readonly options: Required<FakeOptions>;
  private readonly attached = new Set<FakeSession>();
  private readonly known = new Map<string, NativeSessionRef>();

  constructor(options: FakeOptions = {}) {
    this.options = { stepMs: 60, slowMs: 60_000, ...options };
  }

  async health(): Promise<AgentHealth> {
    return {
      available: true,
      version: "fake",
      detail: "This is the fake agent. Nothing it says is real.",
      capabilities: {
        steer: true,
        followUp: true,
        rename: true,
        setModel: true,
        setThinking: true,
        allowAlways: false,
        denyMessage: true,
      },
    };
  }

  async models(): Promise<ModelCatalog> {
    return structuredClone(MODELS);
  }

  async history(cwd?: string): Promise<NativeSessionRef[]> {
    return [...this.known.values()].filter((ref) => cwd === undefined || ref.cwd === cwd);
  }

  async attach(input: AttachInput, sink: AdapterSink): Promise<AttachedSession> {
    const session = new FakeSession(input, sink, this.options, (gone) => {
      this.attached.delete(gone);
    });
    const { nativeId } = session;
    const { cwd, title } = input;
    this.known.set(nativeId, { nativeId, cwd, title, updatedAt: Date.now() });
    this.attached.add(session);
    return session;
  }

  async forget(nativeId: string): Promise<void> {
    this.known.delete(nativeId);
  }

  async shutdown(): Promise<void> {
    await Promise.all([...this.attached].map((session) => session.detach()));
  }

  /** How many sessions are open now. */
  get openSessions(): number {
    return this.attached.size;
  }

  handoffCommand(session: Session): string {
    return `echo ${session.nativeId} is a fake session`;
  }
}
