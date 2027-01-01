// Runtime guards for the unified protocol. Total functions: never throw.
import type {
  AgentHealth,
  AgentKind,
  Approval,
  ApprovalDecision,
  ApprovalResolution,
  CreateSessionInput,
  DaemonEvent,
  HelloFrame,
  ItemKind,
  ResyncFrame,
  SendMessageInput,
  ServerFrame,
  Session,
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

export function isAgentHealth(v: unknown): v is AgentHealth {
  if (!isRecord(v)) return false;
  if (!isBoolean(v.available)) return false;
  if (!isOptionalString(v.version)) return false;
  if (!isOptionalString(v.path)) return false;
  if (!isOptionalString(v.detail)) return false;
  if (v.authed !== undefined && v.authed !== "unknown" && !isBoolean(v.authed)) return false;
  return true;
}

export function isRepo(v: unknown): boolean {
  if (!isRecord(v)) return false;
  return (
    isNonEmptyString(v.id) && isString(v.name) && isString(v.path) && isOptionalString(v.branch)
  );
}

export function isSession(v: unknown): v is Session {
  if (!isRecord(v)) return false;
  if (!isNonEmptyString(v.id)) return false;
  if (!isAgentKind(v.agent)) return false;
  if (!isString(v.nativeId)) return false;
  if (!isString(v.title)) return false;
  if (v.repo !== undefined && !isRepo(v.repo)) return false;
  if (!isString(v.cwd)) return false;
  if (!isSessionStatus(v.status)) return false;
  if (!isBoolean(v.unread)) return false;
  if (!isNumber(v.createdAt) || !isNumber(v.updatedAt)) return false;
  if (!isOptionalString(v.model)) return false;
  if (!isOptionalString(v.modelDisplay)) return false;
  if (!isOptionalString(v.thinking)) return false;
  if (!isOptionalNumber(v.contextPct)) return false;
  if (!isOptionalNumber(v.contextTokens)) return false;
  if (!isOptionalNumber(v.costUsd)) return false;
  if (!isOptionalString(v.pendingApprovalId)) return false;
  if (!isOptionalString(v.lastLine)) return false;
  if (!isOptionalString(v.error)) return false;
  return true;
}

export function isApprovalResolution(v: unknown): v is ApprovalResolution {
  if (!isRecord(v)) return false;
  if (!isApprovalDecision(v.decision)) return false;
  if (!isOptionalString(v.message)) return false;
  if (!isOptionalString(v.value)) return false;
  if (!isOptionalBoolean(v.confirmed)) return false;
  if (typeof v.by !== "string") return false;
  if (!isResolutionBy(v.by)) return false;
  if (!isNumber(v.at)) return false;
  return true;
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
      if (!isRecord(f) || !isString(f.path)) return false;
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
  if (!isApprovalStatus(v.status)) return false;
  if (v.resolution !== undefined && !isApprovalResolution(v.resolution)) return false;
  return true;
}

export function isTimelineItem(v: unknown): v is TimelineItem {
  if (!isRecord(v)) return false;
  if (!isNonEmptyString(v.id)) return false;
  if (!isNonEmptyString(v.sessionId)) return false;
  if (!isNumber(v.seq)) return false;
  if (!isItemKind(v.kind)) return false;
  if (!isNumber(v.createdAt)) return false;
  if (v.status !== undefined && !isOneOf(v.status, ["streaming", "done", "error"])) return false;
  if (!isOptionalString(v.text)) return false;
  if (!isOptionalNumber(v.durationMs)) return false;
  if (v.tool !== undefined) {
    if (!isRecord(v.tool)) return false;
    if (!isString(v.tool.callId)) return false;
    if (!isString(v.tool.name)) return false;
    if (!isString(v.tool.title)) return false;
  }
  if (v.diff !== undefined) {
    if (!isRecord(v.diff) || !Array.isArray(v.diff.files)) return false;
  }
  if (v.image !== undefined) {
    if (!isRecord(v.image) || !isString(v.image.mime)) return false;
  }
  if (v.notice !== undefined) {
    if (!isRecord(v.notice)) return false;
    if (!isString(v.notice.code) || !isString(v.notice.text)) return false;
    if (!isOneOf(v.notice.severity, ["info", "warn", "error"])) return false;
  }
  if (!isOptionalString(v.approvalId)) return false;
  if (!isOptionalString(v.turnId)) return false;
  return true;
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
  if (!isRecord(v.agents)) return false;
  for (const a of AGENT_KINDS) {
    if (!isAgentHealth(v.agents[a])) return false;
  }
  return true;
}

function isResyncFrame(v: Record<string, unknown>): boolean {
  if (v.type !== "resync") return false;
  if (!isNumber(v.fromSeq)) return false;
  if (!isOptionalString(v.reason)) return false;
  return true;
}

function isDaemonStatusAgents(v: unknown): boolean {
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
      return isNonEmptyString(v.sessionId) && isRecord(v.patch);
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
      return isNonEmptyString(v.sessionId) && isNonEmptyString(v.itemId) && isRecord(v.patch);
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
      return isBoolean(v.connected) && isDaemonStatusAgents(v.agents);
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
  if (!isOptionalString(v.title)) return false;
  if (!isOptionalString(v.prompt)) return false;
  if (!isOptionalString(v.model)) return false;
  if (!isOptionalString(v.thinking)) return false;
  if (!isOptionalString(v.nativeId)) return false;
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
  if (!isString(v.text)) return false;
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
