// Turns what pi says into timeline items and status changes. Spec: PLAN.md M3-03.
// It reads and writes nothing, so a recording is all that a test needs.
import { isAbsolute, relative, resolve, sep } from "node:path";
import { isRecord, newItemId, type TimelineItem } from "@cockpit/protocol";
import { type FileDiff, readPatch } from "../util/diff.ts";
import type { AgentEvent, AgentPatch } from "./types.ts";

type Json = Record<string, unknown>;
type Tool = NonNullable<TimelineItem["tool"]>;
type ItemInput = Omit<TimelineItem, "id" | "sessionId" | "seq" | "createdAt">;

export const PREVIEW_CHARS = 4_000;
const TITLE_CHARS = 2_000;
/** What pi reports when a handler tries to change a call that the gate has locked. */
const LOCKED = /^Cannot (assign to read only|add|delete|define) property|object is not extensible/;
const CHANGED = "Blocked: another pi extension tried to change this after you saw it.";

export interface PiMapperOptions {
  sessionId: string;
  cwd: string;
  /** How much of a tool's output to keep. */
  maxOutput?: number;
  now?: () => number;
}

interface OpenTool {
  item: TimelineItem;
  isDenied: boolean;
  /** Shown once the tool has done its work, unless pi sends its own patch. */
  files: FileDiff[];
}

const text = (value: unknown): string => (typeof value === "string" ? value : "");
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const record = (value: unknown): Json => (isRecord(value) ? value : {});
const cut = (value: string, limit: number): string =>
  value.length <= limit ? value : `${value.slice(0, limit - 1)}…`;

/** The text parts of a message or a tool result. */
function plainText(content: unknown): string {
  if (typeof content === "string") return content;
  return list(content)
    .map(record)
    .map((part) => (part.type === "text" ? text(part.text) : ""))
    .join("");
}

/** Short inside the project, and complete outside it. */
export function showPath(path: string, cwd: string): string {
  const full = isAbsolute(path) ? path : resolve(cwd, path);
  const inside = relative(cwd, full);
  if (inside === "") return ".";
  return inside === ".." || inside.startsWith(`..${sep}`) ? full : inside;
}

const NAMES: Record<string, string | undefined> = {
  ...{ read: "read", edit: "edit", write: "edit", bash: "bash", powershell: "bash" },
  ...{ grep: "search", find: "search", ls: "search" },
};

/** The card of a tool call, before it has done anything. */
export function describeTool(callId: string, rawName: string, input: unknown, cwd: string): Tool {
  const args = record(input);
  const path = typeof args.path === "string" ? showPath(args.path, cwd) : "";
  const isWeb = /web|fetch/.test(rawName) && !rawName.startsWith("mcp__");
  const name = NAMES[rawName] ?? (rawName.startsWith("mcp__") ? "mcp" : isWeb ? "web" : "other");
  const base = { callId, name, rawName };
  const shown = (title: string, subtitle = "") => ({
    ...{ ...base, title: cut(title || rawName, TITLE_CHARS) },
    ...(subtitle ? { subtitle: cut(subtitle, TITLE_CHARS) } : {}),
  });
  switch (rawName) {
    case "bash":
    case "powershell":
      return shown(text(args.command));
    case "read":
      return shown(path ? `Read ${path}` : "");
    case "edit":
      return shown(path ? `Edit ${path}` : "");
    case "write":
      return shown(path ? `Write ${path}` : "");
    case "grep":
    case "find":
      return shown(`Search for ${text(args.pattern)}`, path);
    case "ls":
      return shown(`List ${path || "."}`);
    default: {
      const argsPreview = Object.keys(args).length > 0 ? JSON.stringify(args) : "";
      return shown(rawName, argsPreview);
    }
  }
}

/** Usage figures. pi sends `null` for what it doesn't know, such as right after a compaction. */
export function usagePatch(stats: unknown): AgentPatch {
  const { cost, contextUsage } = record(stats);
  const { tokens, percent } = record(contextUsage);
  return {
    ...(typeof cost === "number" ? { costUsd: cost } : {}),
    ...(typeof tokens === "number" ? { contextTokens: tokens } : {}),
    ...(typeof percent === "number" ? { contextPct: Math.min(100, Math.max(0, percent)) } : {}),
  };
}

export function statePatch(state: unknown): AgentPatch {
  const { model, thinkingLevel } = record(state);
  const { provider, id, name } = record(model);
  return {
    ...(typeof provider === "string" && typeof id === "string"
      ? { model: `${provider}/${id}`, modelDisplay: text(name) || id }
      : {}),
    ...(typeof thinkingLevel === "string" ? { thinking: thinkingLevel } : {}),
  };
}

export class PiMapper {
  /** True from the first sign of a run until pi has settled. */
  isRunning = false;
  /** Set while the person is stopping the run. */
  isStopping = false;
  private readonly options: PiMapperOptions;
  private sent: Array<{ text: string; clientMsgId: string }> = [];
  /** The parts of the message that is being written, by their index in it. */
  private blocks = new Map<number, TimelineItem>();
  private finished = new Set<number>();
  private readonly tools = new Map<string, OpenTool>();
  private error: string | null = null;
  private out: AgentEvent[] = [];

  constructor(options: PiMapperOptions) {
    this.options = options;
  }

  /** Remembers what was sent, because pi doesn't return our ids. */
  sending(message: { text: string; clientMsgId: string }): void {
    this.sent.push(message);
  }

  /** For a message that pi refused, or that was dropped from the queue. */
  forget(clientMsgId: string): void {
    this.sent = this.sent.filter((message) => message.clientMsgId !== clientMsgId);
  }

  forgetQueued(texts: string[]): void {
    for (const each of texts) this.take(each);
  }

  /** For a message that pi dealt with itself, such as a command of an extension. */
  handled(clientMsgId: string): AgentEvent[] {
    const message = this.sent.find((each) => each.clientMsgId === clientMsgId);
    this.forget(clientMsgId);
    if (message) this.add({ kind: "user_message", status: "done", ...message });
    return this.flush();
  }

  /** The card of this call now waits for a person. */
  asked(callId: string, approvalId: string, files: FileDiff[] = []): AgentEvent[] {
    const tool = this.tools.get(callId);
    if (tool) {
      tool.files = files;
      this.change(tool, { approvalId });
    }
    return this.flush();
  }

  answered(callId: string, isAllowed: boolean): void {
    const tool = this.tools.get(callId);
    if (tool) tool.isDenied = !isAllowed;
  }

  /** Ends whatever is open, for a pi that is gone. */
  endAll(): AgentEvent[] {
    this.endBlocks([]);
    for (const callId of [...this.tools.keys()]) this.endTool(callId, {}, this.isStopping);
    this.isRunning = false;
    return this.flush();
  }

  read(value: unknown): AgentEvent[] {
    const message = record(value);
    switch (message.type) {
      case "response":
        if (message.command === "prompt" && record(message.data).disposition === "started") {
          this.begin();
        }
        break;
      case "agent_start":
        this.begin();
        break;
      case "message_start":
        if (record(message.message).role === "user") this.userMessage(record(message.message));
        if (record(message.message).role === "assistant") this.endBlocks([]);
        break;
      case "message_update":
        this.part(record(message.assistantMessageEvent));
        break;
      case "message_end":
        if (record(message.message).role === "assistant") this.endMessage(record(message.message));
        break;
      case "tool_execution_start":
        this.openTool(text(message.toolCallId), text(message.toolName), message.args);
        break;
      case "tool_execution_update":
        this.toolProgress(text(message.toolCallId), message.partialResult);
        break;
      case "tool_execution_end":
        this.endTool(text(message.toolCallId), message, this.isStopping);
        break;
      case "agent_settled":
        this.settle(message.aborted === true);
        break;
      default:
        this.news(message);
    }
    return this.flush();
  }

  /** Everything that is not about one message or tool. */
  private news(message: Json): void {
    switch (message.type) {
      case "queue_update": {
        const steering = list(message.steering).map(text);
        const followUp = list(message.followUp).map(text);
        const isEmpty = steering.length + followUp.length === 0;
        this.patch({ queue: isEmpty ? null : { steering, followUp } });
        return;
      }
      case "session_info_changed":
        if (text(message.name)) this.patch({ title: text(message.name) });
        return;
      case "thinking_level_changed":
        if (text(message.level)) this.patch({ thinking: text(message.level) });
        return;
      case "compaction_end":
        if (message.aborted === true) return;
        if (message.result) {
          this.notice("compacted", "pi shortened its memory of this conversation.", "info");
          return;
        }
        this.notice("compaction_failed", "pi could not shorten its memory.", "warn");
        return;
      case "auto_retry_start": {
        const why = cut(text(message.errorMessage), 300);
        this.notice("retry", `The model did not answer, so pi tries again. ${why}`, "warn");
        return;
      }
      case "extension_error": {
        const why = cut(text(message.error), 300);
        this.notice("extension_error", `A pi extension failed: ${why}`, "warn");
        return;
      }
      case "extension_ui_request": {
        const { method, notifyType } = message;
        if (method !== "notify" || (notifyType !== "warning" && notifyType !== "error")) return;
        const severity = notifyType === "error" ? "error" : "warn";
        this.notice("pi_notice", cut(text(message.message), PREVIEW_CHARS), severity);
        return;
      }
    }
  }

  private begin(): void {
    if (this.isRunning) return;
    this.isRunning = true;
    this.error = null;
    const { sessionId } = this.options;
    this.out.push({ type: "session_status", sessionId, status: "running" });
  }

  private settle(isAborted: boolean): void {
    this.endBlocks([]);
    const isStopped = isAborted || this.isStopping;
    for (const callId of [...this.tools.keys()]) this.endTool(callId, {}, isStopped);
    if (!this.isRunning) return;
    this.isRunning = false;
    const { sessionId } = this.options;
    if (this.error !== null && !isStopped) {
      this.add({ kind: "error", status: "error", text: this.error });
      const failed = { status: "error", error: this.error } as const;
      this.out.push({ type: "session_status", sessionId, ...failed });
      return;
    }
    this.add({ kind: "turn_summary", status: "done", text: isStopped ? "Stopped" : "Done" });
    this.out.push({ type: "session_status", sessionId, status: "idle" });
  }

  private take(said: string): { text: string; clientMsgId: string } | undefined {
    let index = this.sent.findIndex((message) => message.text === said);
    // pi replaces a prompt template or a skill by its content.
    if (index === -1) index = this.sent.findIndex((message) => message.text.startsWith("/"));
    return index === -1 ? undefined : this.sent.splice(index, 1)[0];
  }

  private userMessage({ content }: Json): void {
    const said = plainText(content);
    this.add({ kind: "user_message", status: "done", text: said, ...this.take(said) });
  }

  private part({ type, contentIndex, delta, content, toolCall }: Json): void {
    const index = Number(contentIndex);
    const [, kind, step] = /^(text|thinking)_(delta|end)$/.exec(text(type)) ?? [];
    if (step === "delta" && text(delta)) {
      const channel = kind === "thinking" ? "thinking" : "text";
      const item = this.blocks.get(index) ?? this.openBlock(index, channel);
      const { sessionId, id: itemId } = item;
      this.out.push({ type: "item_delta", sessionId, itemId, channel, delta: text(delta) });
      this.blocks.set(index, { ...item, text: `${item.text ?? ""}${text(delta)}` });
    } else if (step === "end") {
      this.endBlock(index, kind === "thinking" ? "thinking" : "text", text(content));
    } else if (type === "toolcall_end") {
      const { id, name, arguments: args } = record(toolCall);
      this.openTool(text(id), text(name), args);
    }
  }

  private openBlock(index: number, channel: "text" | "thinking"): TimelineItem {
    const kind = channel === "thinking" ? "thinking" : "assistant_text";
    const item = this.add({ kind, status: "streaming", text: "" });
    this.blocks.set(index, item);
    return item;
  }

  private endBlock(index: number, channel: "text" | "thinking", whole: string): void {
    if (this.finished.has(index)) return;
    this.finished.add(index);
    const open = this.blocks.get(index);
    this.blocks.delete(index);
    // Some models send empty parts.
    if (!open && whole.trim() === "") return;
    this.end({ ...(open ?? this.openBlock(index, channel)), text: whole || open?.text || "" });
    this.blocks.delete(index);
  }

  /** Uses the final content of the message where there is some. */
  private endBlocks(content: unknown[]): void {
    content.map(record).forEach((part, index) => {
      if (part.type === "text") this.endBlock(index, "text", text(part.text));
      if (part.type === "thinking") this.endBlock(index, "thinking", text(part.thinking));
    });
    for (const [index, item] of [...this.blocks]) {
      this.endBlock(index, item.kind === "thinking" ? "thinking" : "text", item.text ?? "");
    }
    this.finished = new Set();
  }

  private endMessage({ content, stopReason, errorMessage }: Json): void {
    this.endBlocks(list(content));
    // pi may try again by itself, so the run has only failed if this is still set when it settles.
    const isFailed = stopReason === "error";
    this.error = isFailed ? cut(text(errorMessage) || "The model failed.", PREVIEW_CHARS) : null;
  }

  private openTool(callId: string, name: string, args: unknown): void {
    if (!callId || this.tools.has(callId)) return;
    const tool = describeTool(callId, name, args, this.options.cwd);
    const item = this.add({ kind: "tool_call", status: "streaming", tool });
    this.tools.set(callId, { item, isDenied: false, files: [] });
  }

  private toolProgress(callId: string, result: unknown): void {
    const open = this.tools.get(callId);
    const resultPreview = plainText(record(result).content).slice(-PREVIEW_CHARS);
    if (!open?.item.tool || open.item.tool.resultPreview === resultPreview || !resultPreview)
      return;
    this.change(open, { tool: { ...open.item.tool, resultPreview } });
  }

  private endTool(callId: string, message: Json, isStopped: boolean): void {
    const open = this.tools.get(callId);
    if (!open?.item.tool) return;
    this.tools.delete(callId);
    const { isError, result, durationMs } = message;
    const isCut = result === undefined;
    const { maxOutput = 65_536 } = this.options;
    const said = plainText(record(result).content);
    const output = LOCKED.test(said) ? CHANGED : said;
    const shown: Tool = { ...open.item.tool };
    if (output) shown.resultPreview = cut(output, PREVIEW_CHARS);
    if (output.length > PREVIEW_CHARS) shown.output = output.slice(-maxOutput);
    if (output.length > maxOutput) shown.truncated = true;
    const isFailed = isError === true || isCut;
    if (isFailed && isStopped) shown.outcome = "stopped";
    else if (isFailed && open.isDenied) shown.outcome = "denied";
    else if (isFailed) shown.isError = true;
    this.end({
      ...{ ...open.item, tool: shown },
      status: isFailed && shown.outcome !== "denied" ? "error" : "done",
      ...(typeof durationMs === "number" ? { durationMs } : {}),
    });
    if (!isFailed) this.diff(result, open.files);
  }

  private diff(result: unknown, asked: FileDiff[]): void {
    const made = readPatch(text(record(record(result).details).patch));
    const { cwd } = this.options;
    const files = (made.length > 0 ? made : asked).map((file) => ({
      ...file,
      path: showPath(file.path, cwd),
    }));
    if (files.length === 0) return;
    const sum = (key: "additions" | "deletions") =>
      files.reduce((total, file) => total + file[key], 0);
    const diff = { files, additions: sum("additions"), deletions: sum("deletions") };
    this.add({ kind: "diff", status: "done", diff });
  }

  private notice(code: string, said: string, severity: "info" | "warn" | "error"): void {
    this.add({ kind: "notice", status: "done", notice: { code, text: said.trim(), severity } });
  }

  private patch(patch: AgentPatch): void {
    this.out.push({ type: "session_patch", sessionId: this.options.sessionId, patch });
  }

  private add(input: ItemInput): TimelineItem {
    const { sessionId, now = Date.now } = this.options;
    const item = { ...input, id: newItemId(), sessionId, createdAt: now() };
    this.out.push({ type: "item_start", item });
    return { ...item, seq: 0 };
  }

  private change(open: OpenTool, patch: Partial<TimelineItem>): void {
    open.item = { ...open.item, ...patch };
    const { sessionId, id: itemId } = open.item;
    this.out.push({ type: "item_update", sessionId, itemId, patch });
  }

  private end({ seq: _seq, ...item }: TimelineItem): void {
    const { sessionId, id: itemId, status } = item;
    const done = { ...item, status: status === "streaming" ? ("done" as const) : status };
    this.out.push({ type: "item_end", sessionId, itemId, item: done });
  }

  private flush(): AgentEvent[] {
    const out = this.out;
    this.out = [];
    return out;
  }
}
