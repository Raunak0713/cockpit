// Runtime guards for the unified protocol. Total functions: never throw.
import type {
  AgentCapabilities,
  AgentHealth,
  AgentKind,
  Approval,
  ApprovalDecision,
  ApprovalMode,
  ApprovalQuestion,
  ApprovalResolution,
  CreateSessionInput,
  DaemonEvent,
  HelloFrame,
  ItemKind,
  ResyncFrame,
  SendMessageInput,
  ServerFrame,
  Session,
  SessionPatch,
  SessionStatus,
  TimelineItem,
} from "./types.ts";

export const AGENT_KINDS: readonly AgentKind[] = ["pi", "codex", "claude"];

export const SESSION_STATUSES: readonly SessionStatus[] = [
  "connecting",
  "idle",
  "running",
  "needs_you",
  "error",
  "closed",
];

export const ITEM_KINDS: readonly ItemKind[] = [
  "user_message",
  "assistant_text",
  "thinking",
  "tool_call",
  "diff",
  "image",
  "notice",
  "error",
  "approval",
  "turn_summary",
];

export const APPROVAL_KINDS: readonly Approval["kind"][] = [
  "command",
  "file_change",
  "permissions",
  "confirm",
  "select",
  "input",
  "editor",
  "question",
];

export const APPROVAL_RISKS: readonly Approval["risk"][number][] = [
  "runs_command",
  "writes_files",
  "network",
  "destructive",
  "outside_repo",
  "opaque",
];

export const APPROVAL_STATUSES: readonly Approval["status"][] = [
  "pending",
  "resolved",
  "expired",
  "cancelled",
];

export const APPROVAL_DECISIONS: readonly ApprovalDecision[] = [
  "allow_once",
  "allow_always",
  "deny",
  "deny_with_message",
  "cancel",
  "expired",
];

export const RESOLUTION_BY: readonly ApprovalResolution["by"][] = ["phone", "daemon", "timeout"];

export const DISPOSITIONS: readonly SendMessageInput["disposition"][] = [
  "auto",
  "steer",
  "follow_up",
];

export const APPROVAL_MODES: readonly ApprovalMode[] = ["ask", "auto_edits"];

/** Longest prompt or message a phone may send. */
export const MAX_PROMPT_CHARS = 100_000;
export const MAX_TITLE_CHARS = 200;

const KNOWN_EVENT_TYPES: ReadonlySet<string> = new Set([
  "session_upsert",
  "session_status",
  "session_patch",
  "item_start",
  "item_delta",
  "item_update",
  "item_end",
  "approval_request",
  "approval_resolved",
  "session_removed",
  "daemon_status",
  "heartbeat",
  "hello",
  "resync",
]);

export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function isString(v: unknown): v is string {
  return typeof v === "string";
}

export function isNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

export function isBoolean(v: unknown): v is boolean {
  return typeof v === "boolean";
}

export function isNonEmptyString(v: unknown): v is string {
  return typeof v === "string" && v.length > 0;
}

export function isOptionalString(v: unknown): boolean {
  return v === undefined || typeof v === "string";
}

export function isOptionalNumber(v: unknown): boolean {
  return v === undefined || isNumber(v);
}

export function isOptionalBoolean(v: unknown): boolean {
  return v === undefined || typeof v === "boolean";
}

type Check = (v: unknown) => boolean;

function optional(check: Check): Check {
  return (v) => v === undefined || check(v);
}

function isArrayOf(check: Check): Check {
  return (v) => Array.isArray(v) && v.every(check);
}

const isStringArray = isArrayOf(isString);

function isTextUpTo(max: number): Check {
  return (v) => typeof v === "string" && v.length <= max;
}

function isOneOf<T extends string>(v: unknown, allowed: readonly T[]): v is T {
  return typeof v === "string" && (allowed as readonly string[]).includes(v);
}

export function isAgentKind(v: unknown): v is AgentKind {
  return isOneOf(v, AGENT_KINDS);
}

export function isSessionStatus(v: unknown): v is SessionStatus {
  return isOneOf(v, SESSION_STATUSES);
}

export function isItemKind(v: unknown): v is ItemKind {
  return isOneOf(v, ITEM_KINDS);
}

export function isApprovalKind(v: unknown): v is Approval["kind"] {
  return isOneOf(v, APPROVAL_KINDS);
}

export function isApprovalStatus(v: unknown): v is Approval["status"] {
  return isOneOf(v, APPROVAL_STATUSES);
}

export function isApprovalDecision(v: unknown): v is ApprovalDecision {
  return isOneOf(v, APPROVAL_DECISIONS);
}

export function isApprovalRisk(v: unknown): boolean {
  return isOneOf(v, APPROVAL_RISKS);
}

export function isResolutionBy(v: unknown): boolean {
  return isOneOf(v, RESOLUTION_BY);
}

export function isApprovalMode(v: unknown): v is ApprovalMode {
  return isOneOf(v, APPROVAL_MODES);
}

const CAPABILITIES: ReadonlyArray<keyof AgentCapabilities> = [
  "steer",
  "followUp",
  "rename",
  "setModel",
  "setThinking",
  "allowAlways",
  "denyMessage",
];

function isAgentCapabilities(v: unknown): v is AgentCapabilities {
  return isRecord(v) && CAPABILITIES.every((key) => isBoolean(v[key]));
}

export function isAgentHealth(v: unknown): v is AgentHealth {
  if (!isRecord(v)) return false;
  if (!isBoolean(v.available)) return false;
  if (!isOptionalString(v.version)) return false;
  if (!isOptionalString(v.path)) return false;
  if (!isOptionalString(v.detail)) return false;
  if (v.authed !== undefined && v.authed !== "unknown" && !isBoolean(v.authed)) return false;
  if (v.capabilities !== undefined && !isAgentCapabilities(v.capabilities)) return false;
  return true;
}

export function isRepo(v: unknown): boolean {
  if (!isRecord(v)) return false;
  return (
    isNonEmptyString(v.id) && isString(v.name) && isString(v.path) && isOptionalString(v.branch)
  );
}

function isQueue(v: unknown): boolean {
  return isRecord(v) && isStringArray(v.steering) && isStringArray(v.followUp);
}

type RequiredKeys<T> = { [K in keyof T]-?: undefined extends T[K] ? never : K }[keyof T];
/** One check per field, so a field added to the type cannot be forgotten here. */
type RequiredChecks<T> = Record<RequiredKeys<T>, Check>;
type OptionalChecks<T> = Record<Exclude<keyof T, RequiredKeys<T>>, Check>;

const SESSION_REQUIRED: RequiredChecks<Session> = {
  id: isNonEmptyString,
  agent: isAgentKind,
  nativeId: isString,
  title: isString,
  cwd: isString,
  status: isSessionStatus,
  unread: isBoolean,
  createdAt: isNumber,
  updatedAt: isNumber,
};

const SESSION_OPTIONAL: OptionalChecks<Session> = {
  repo: isRepo,
  model: isString,
  modelDisplay: isString,
  thinking: isString,
  contextPct: isNumber,
  contextTokens: isNumber,
  costUsd: isNumber,
  pendingApprovalId: isString,
  lastLine: isString,
  error: isString,
  queue: isQueue,
  approvalMode: isApprovalMode,
};

function matches(v: Record<string, unknown>, checks: Record<string, Check>): boolean {
  return Object.entries(checks).every(([key, check]) => check(v[key]));
}

function matchesIfPresent(v: Record<string, unknown>, checks: Record<string, Check>): boolean {
  return Object.entries(checks).every(([key, check]) => v[key] === undefined || check(v[key]));
}

export function isSession(v: unknown): v is Session {
  return isRecord(v) && matches(v, SESSION_REQUIRED) && matchesIfPresent(v, SESSION_OPTIONAL);
}

/** `null` is allowed only where removing the field still leaves a valid session. */
export function isSessionPatch(v: unknown): v is SessionPatch {
  if (!isRecord(v) || !matchesIfPresent(v, SESSION_REQUIRED)) return false;
  return Object.entries(SESSION_OPTIONAL).every(
    ([key, check]) => v[key] === undefined || v[key] === null || check(v[key]),
  );
}

export function isAnswers(v: unknown): v is Record<string, string[]> {
  return isRecord(v) && Object.values(v).every(isStringArray);
}

export function isApprovalResolution(v: unknown): v is ApprovalResolution {
  if (!isRecord(v)) return false;
  if (!isApprovalDecision(v.decision)) return false;
  if (!isOptionalString(v.message)) return false;
  if (!isOptionalString(v.value)) return false;
  if (!isOptionalBoolean(v.confirmed)) return false;
  if (v.answers !== undefined && !isAnswers(v.answers)) return false;
  if (typeof v.by !== "string") return false;
  if (!isResolutionBy(v.by)) return false;
  if (!isNumber(v.at)) return false;
  return true;
}

function isQuestionOption(v: unknown): boolean {
  return isRecord(v) && isString(v.label) && isOptionalString(v.description);
}

export function isApprovalQuestion(v: unknown): v is ApprovalQuestion {
  if (!isRecord(v)) return false;
  if (!isNonEmptyString(v.id)) return false;
  if (!isOptionalString(v.header)) return false;
  if (!isString(v.question)) return false;
  if (!optional(isArrayOf(isQuestionOption))(v.options)) return false;
  if (!isOptionalBoolean(v.multiSelect)) return false;
  if (!isOptionalBoolean(v.allowOther)) return false;
  return isOptionalBoolean(v.isSecret);
}

export function isApproval(v: unknown): v is Approval {
  if (!isRecord(v)) return false;
  if (!isNonEmptyString(v.id)) return false;
  if (!isNonEmptyString(v.sessionId)) return false;
  if (!isAgentKind(v.agent)) return false;
  if (!isNumber(v.createdAt)) return false;
  if (!isApprovalKind(v.kind)) return false;
  if (!isString(v.title)) return false;
  if (!isOptionalString(v.message)) return false;
  if (!isOptionalString(v.command)) return false;
  if (!isOptionalString(v.cwd)) return false;
  if (v.files !== undefined) {
    if (!Array.isArray(v.files)) return false;
    for (const f of v.files) {
      if (!isRecord(f) || !isString(f.path) || !isOptionalString(f.diff)) return false;
    }
  }
  if (v.permissions !== undefined) {
    if (!Array.isArray(v.permissions)) return false;
    for (const p of v.permissions) {
      if (!isRecord(p) || !isString(p.resource) || !isString(p.access)) return false;
    }
  }
  if (v.options !== undefined) {
    if (!Array.isArray(v.options) || !v.options.every(isString)) return false;
  }
  if (!isOptionalString(v.placeholder)) return false;
  if (!isOptionalString(v.prefill)) return false;
  if (!Array.isArray(v.risk)) return false;
  for (const r of v.risk) {
    if (!isApprovalRisk(r)) return false;
  }
  if (!isOptionalBoolean(v.destructive)) return false;
  if (!isOptionalNumber(v.timeoutMs)) return false;
  if (!isOptionalBoolean(v.allowAlways)) return false;
  if (!optional(isArrayOf(isApprovalQuestion))(v.questions)) return false;
  if (!isOptionalString(v.reason)) return false;
  if (!isApprovalStatus(v.status)) return false;
  if (v.resolution !== undefined && !isApprovalResolution(v.resolution)) return false;
  return true;
}

function isDiffLine(v: unknown): boolean {
  return isRecord(v) && isOneOf(v.type, ["ctx", "add", "del"]) && isString(v.text);
}

function isDiffHunk(v: unknown): boolean {
  return (
    isRecord(v) &&
    isNumber(v.oldStart) &&
    isNumber(v.oldLines) &&
    isNumber(v.newStart) &&
    isNumber(v.newLines) &&
    isArrayOf(isDiffLine)(v.lines)
  );
}

function isDiffFile(v: unknown): boolean {
  return (
    isRecord(v) &&
    isString(v.path) &&
    isNumber(v.additions) &&
    isNumber(v.deletions) &&
    optional(isArrayOf(isDiffHunk))(v.hunks)
  );
}

function isDiff(v: unknown): boolean {
  return (
    isRecord(v) &&
    isArrayOf(isDiffFile)(v.files) &&
    isOptionalNumber(v.additions) &&
    isOptionalNumber(v.deletions)
  );
}

function isTool(v: unknown): boolean {
  return (
    isRecord(v) &&
    isString(v.callId) &&
    isString(v.name) &&
    isString(v.title) &&
    (v.outcome === undefined || isOneOf(v.outcome, ["denied", "stopped"]))
  );
}

function isImage(v: unknown): boolean {
  return isRecord(v) && isString(v.mime);
}

function isNotice(v: unknown): boolean {
  return (
    isRecord(v) &&
    isString(v.code) &&
    isString(v.text) &&
    isOneOf(v.severity, ["info", "warn", "error"])
  );
}

const ITEM_REQUIRED: RequiredChecks<TimelineItem> = {
  id: isNonEmptyString,
  sessionId: isNonEmptyString,
  seq: isNumber,
  kind: isItemKind,
  createdAt: isNumber,
};

const ITEM_OPTIONAL: OptionalChecks<TimelineItem> = {
  status: (v) => isOneOf(v, ["streaming", "done", "error"]),
  text: isString,
  durationMs: isNumber,
  tool: isTool,
  diff: isDiff,
  image: isImage,
  notice: isNotice,
  approvalId: isString,
  turnId: isString,
  clientMsgId: isString,
};

export function isTimelineItem(v: unknown): v is TimelineItem {
  return isRecord(v) && matches(v, ITEM_REQUIRED) && matchesIfPresent(v, ITEM_OPTIONAL);
}

export function isItemPatch(v: unknown): v is Partial<TimelineItem> {
  return isRecord(v) && matchesIfPresent(v, ITEM_REQUIRED) && matchesIfPresent(v, ITEM_OPTIONAL);
}

function hasSeq(v: Record<string, unknown>): boolean {
  return isNumber(v.seq);
}

function isHelloFrame(v: Record<string, unknown>): boolean {
  if (v.type !== "hello") return false;
  if (!hasSeq(v)) return false;
  if (!isNumber(v.time)) return false;
  if (!isRecord(v.daemon)) return false;
  if (!isNonEmptyString(v.daemon.id)) return false;
  if (!isString(v.daemon.name) || !isString(v.daemon.version)) return false;
  return isAgentHealthMap(v.agents);
}

function isResyncFrame(v: Record<string, unknown>): boolean {
  if (v.type !== "resync") return false;
  if (!isNumber(v.fromSeq)) return false;
  if (!isOptionalString(v.reason)) return false;
  return true;
}

export function isAgentHealthMap(v: unknown): v is Record<AgentKind, AgentHealth> {
  if (!isRecord(v)) return false;
  for (const a of AGENT_KINDS) {
    if (!isAgentHealth(v[a])) return false;
  }
  return true;
}

export function isDaemonEvent(v: unknown): v is DaemonEvent {
  if (!isRecord(v)) return false;
  if (!isString(v.type) || v.type.length === 0) return false;
  // Forward compatibility: unknown event types are accepted and ignored by reducers.
  if (!KNOWN_EVENT_TYPES.has(v.type)) return true;
  if (v.type === "hello") return isHelloFrame(v);
  if (v.type === "resync") return isResyncFrame(v);
  if (!hasSeq(v)) return false;

  switch (v.type) {
    case "session_upsert":
      return isSession(v.session);
    case "session_status":
      return (
        isNonEmptyString(v.sessionId) &&
        isSessionStatus(v.status) &&
        isOptionalString(v.lastLine) &&
        isOptionalString(v.error)
      );
    case "session_patch":
      return isNonEmptyString(v.sessionId) && isSessionPatch(v.patch);
    case "item_start":
    case "item_end":
      return isTimelineItem(v.item);
    case "item_delta":
      return (
        isNonEmptyString(v.sessionId) &&
        isNonEmptyString(v.itemId) &&
        isString(v.delta) &&
        isOneOf(v.channel, ["text", "thinking"])
      );
    case "item_update":
      return isNonEmptyString(v.sessionId) && isNonEmptyString(v.itemId) && isItemPatch(v.patch);
    case "approval_request":
      return isApproval(v.approval);
    case "approval_resolved":
      return (
        isNonEmptyString(v.approvalId) &&
        isNonEmptyString(v.sessionId) &&
        isApprovalResolution(v.resolution)
      );
    case "session_removed":
      return isNonEmptyString(v.sessionId);
    case "daemon_status":
      return isBoolean(v.connected) && isAgentHealthMap(v.agents);
    case "heartbeat":
      return isNumber(v.at);
    default:
      return false;
  }
}

export function isServerFrame(v: unknown): v is ServerFrame {
  if (!isRecord(v)) return false;
  if (v.type === "hello") return isHelloFrame(v);
  if (v.type === "resync") return isResyncFrame(v);
  return isDaemonEvent(v);
}

export function isCreateSessionInput(v: unknown): v is CreateSessionInput {
  if (!isRecord(v)) return false;
  if (!isAgentKind(v.agent)) return false;
  if (!isNonEmptyString(v.cwd)) return false;
  if (!optional(isTextUpTo(MAX_TITLE_CHARS))(v.title)) return false;
  if (!optional(isTextUpTo(MAX_PROMPT_CHARS))(v.prompt)) return false;
  if (!isOptionalString(v.model)) return false;
  if (!isOptionalString(v.thinking)) return false;
  if (!isOptionalString(v.nativeId)) return false;
  if (!isOptionalString(v.clientReqId)) return false;
  if (v.approvalMode !== undefined && !isApprovalMode(v.approvalMode)) return false;
  if (v.mode !== undefined && v.mode !== "new" && v.mode !== "resume") return false;
  if (v.images !== undefined) {
    if (!Array.isArray(v.images)) return false;
    for (const img of v.images) {
      if (!isRecord(img) || !isString(img.mime) || !isString(img.base64)) return false;
    }
  }
  return true;
}

export function isSendMessageInput(v: unknown): v is SendMessageInput {
  if (!isRecord(v)) return false;
  if (!isNonEmptyString(v.sessionId)) return false;
  if (!isNonEmptyString(v.clientMsgId)) return false;
  if (!isTextUpTo(MAX_PROMPT_CHARS)(v.text)) return false;
  if (!isOneOf(v.disposition, DISPOSITIONS)) return false;
  if (v.images !== undefined) {
    if (!Array.isArray(v.images)) return false;
    for (const img of v.images) {
      if (!isRecord(img) || !isString(img.mime) || !isString(img.base64)) return false;
    }
  }
  return true;
}

export function isHello(v: unknown): v is HelloFrame {
  return isRecord(v) && isHelloFrame(v);
}

export function isResync(v: unknown): v is ResyncFrame {
  return isRecord(v) && isResyncFrame(v);
}
