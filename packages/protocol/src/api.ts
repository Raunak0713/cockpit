// REST and WebSocket contract shared by the daemon and the app. Spec: PLAN.md Sections 7.3 and 7.4.
// Routes from later milestones add their types here when they are built.
import {
  isAgentHealthMap,
  isAgentKind,
  isAnswers,
  isApproval,
  isApprovalMode,
  isBoolean,
  isNonEmptyString,
  isOptionalString,
  isRecord,
  isSession,
  isString,
  isTimelineItem,
  MAX_PROMPT_CHARS,
} from "./guards.ts";
import type {
  AgentKind,
  Approval,
  ApprovalMode,
  ClientFrame,
  InboxSnapshot,
  ItemsPage,
  ResolveApprovalInput,
  SendMessageInput,
  Session,
} from "./types.ts";

export type ApiErrorCode =
  | "bad_request"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "too_large"
  | "rate_limited"
  | "agent_unavailable"
  | "internal";

export const API_ERROR_STATUS: Readonly<Record<ApiErrorCode, number>> = {
  bad_request: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  too_large: 413,
  rate_limited: 429,
  agent_unavailable: 503,
  internal: 500,
};

export interface ApiErrorBody {
  error: { code: ApiErrorCode; message: string; detail?: Record<string, unknown> };
}

/** `GET /health` */
export interface HealthResponse {
  ok: boolean;
  version: string;
}

/** `POST /v1/pair/exchange`. Holds the secret from the QR code, or the 6 digits typed by hand. */
export type PairExchangeRequest = {
  deviceName: string;
  /** The phone's login from before, if it was paired with this Mac. The new one takes its place. */
  oldToken?: string;
} & ({ token: string } | { code: string });

/** The only time the phone's token is sent. */
export interface PairExchangeResponse {
  deviceToken: string;
  device: { id: string; name: string };
  daemon: { id: string; name: string; version: string };
}

/** A phone that is paired. */
export interface PairedPhone {
  id: string;
  name: string;
  createdAt: number;
  lastSeenAt?: number;
}

/** `GET /v1/devices`. The one that was paired last comes first. */
export interface DevicesResponse {
  devices: PairedPhone[];
}

/** `GET /v1/me` */
export interface MeResponse {
  device: { id: string; name: string };
  daemon: { id: string; name: string; version: string };
}

/** `GET /v1/sessions/:id`, `POST /v1/sessions` */
export interface SessionResponse {
  session: Session;
}

/** `POST /v1/sessions/:id/messages`. The session comes from the path. */
export type SendMessageRequest = Omit<SendMessageInput, "sessionId">;

/** `maybe_sent`: the daemon crashed before saving the result, so the person decides. */
export interface SendMessageResponse {
  status: "sent" | "maybe_sent";
}

/** `POST /v1/sessions/:id/mode` */
export interface SetModeRequest {
  approvalMode: ApprovalMode;
}

/** `POST /v1/sessions/:id/model`. Changes what is given, for this session only. */
export interface SetModelRequest {
  model?: string;
  thinking?: string;
}

/** `POST /v1/sessions/:id/stop`. The messages that were still queued, so the text isn't lost. */
export interface StopResponse {
  clearedQueue: string[];
}

/** `GET /v1/approvals/:id`, `POST /v1/approvals/:id/resolve` */
export interface ApprovalResponse {
  approval: Approval;
}

/** A folder in which an agent may start. */
export interface Folder {
  path: string;
  name: string;
  /** Only for a git folder that is on a branch. */
  branch?: string;
}

/** `GET /v1/folders`. Sorted by name. */
export interface FoldersResponse {
  folders: Folder[];
}

export interface ModelChoice {
  id: string;
  name: string;
  /** Who is paid for it. */
  provider: string;
  /** Only if the provider says so. A missing price does not mean that it costs nothing. */
  isFree: boolean;
  /** In dollars for a million tokens. */
  price?: { input: number; output: number };
  /** How much it can be told to think, in the words of the agent. Empty if that is not known. */
  levels: string[];
}

/** `GET /v1/agents/:id/models` */
export interface ModelsResponse {
  models: ModelChoice[];
}

/** One exact command that may always run in one project. */
export interface Rule {
  id: string;
  agent: AgentKind;
  /** The project's folder. */
  cwd: string;
  command: string;
  createdAt: number;
}

/** `GET /v1/rules`. Newest first. */
export interface RulesResponse {
  rules: Rule[];
}

/** `GET /v1/settings/notifications`, and the reply to a change of them. */
export interface NotificationSettings {
  isOn: boolean;
  /** The ntfy server that the messages go through. */
  server: string;
  /** Whoever knows it can read the messages. */
  topic: string;
}

/** `POST /v1/settings/notifications`. Changes what is given. */
export interface SetNotificationsRequest {
  isOn?: boolean;
  /** The app's own address, which a tap on a message opens. Each page is added to its end. */
  link?: string;
}

export interface AuditEntry {
  at: number;
  action: string;
  deviceId?: string;
  sessionId?: string;
  approvalId?: string;
  /** Redacted. */
  detail?: string;
}

/** `GET /v1/audit?limit=`. Newest first. */
export interface AuditResponse {
  entries: AuditEntry[];
}

/** A phone's name ends up in a question on the Mac, so it has to stay readable. */
export const MAX_DEVICE_NAME_CHARS = 64;

const PHONE_DECISIONS: readonly string[] = [
  "allow_once",
  "allow_always",
  "deny",
  "deny_with_message",
] satisfies ReadonlyArray<ResolveApprovalInput["decision"]>;

function isSeq(v: unknown): v is number {
  return typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
}

function isShortText(v: unknown): boolean {
  return isString(v) && v.length <= MAX_PROMPT_CHARS;
}

export function isApiErrorBody(v: unknown): v is ApiErrorBody {
  if (!isRecord(v) || !isRecord(v.error)) return false;
  const { code, message, detail } = v.error;
  if (!isString(code) || !Object.hasOwn(API_ERROR_STATUS, code)) return false;
  return isString(message) && (detail === undefined || isRecord(detail));
}

export function isPairExchangeRequest(v: unknown): v is PairExchangeRequest {
  if (!isRecord(v) || !isString(v.deviceName)) return false;
  if (v.deviceName.trim() === "" || v.deviceName.length > MAX_DEVICE_NAME_CHARS) return false;
  if (v.oldToken !== undefined && !isNonEmptyString(v.oldToken)) return false;
  // Exactly one of the two, so that it is always clear which one was wrong.
  if (v.code === undefined) return isNonEmptyString(v.token);
  return v.token === undefined && isNonEmptyString(v.code);
}

export function isPairExchangeResponse(v: unknown): v is PairExchangeResponse {
  if (!isRecord(v) || !isRecord(v.device) || !isRecord(v.daemon)) return false;
  const { device, daemon } = v;
  const texts = [v.deviceToken, device.id, device.name, daemon.id, daemon.name, daemon.version];
  return texts.every(isNonEmptyString);
}

export function isResolveApprovalInput(v: unknown): v is ResolveApprovalInput {
  if (!isRecord(v)) return false;
  if (!isString(v.decision) || !PHONE_DECISIONS.includes(v.decision)) return false;
  if (v.message !== undefined && !isShortText(v.message)) return false;
  if (v.value !== undefined && !isShortText(v.value)) return false;
  if (v.answers === undefined) return true;
  return isAnswers(v.answers) && Object.values(v.answers).flat().every(isShortText);
}

export function isSendMessageResponse(v: unknown): v is SendMessageResponse {
  return isRecord(v) && (v.status === "sent" || v.status === "maybe_sent");
}

export function isSetModeRequest(v: unknown): v is SetModeRequest {
  return isRecord(v) && isApprovalMode(v.approvalMode);
}

export function isSetModelRequest(v: unknown): v is SetModelRequest {
  if (!isRecord(v)) return false;
  const given = [v.model, v.thinking].filter((each) => each !== undefined);
  return given.length > 0 && given.every(isNonEmptyString);
}

export function isStopResponse(v: unknown): v is StopResponse {
  return isRecord(v) && Array.isArray(v.clearedQueue) && v.clearedQueue.every(isString);
}

export function isSessionResponse(v: unknown): v is SessionResponse {
  return isRecord(v) && isSession(v.session);
}

const isFolder = (v: unknown): v is Folder =>
  isRecord(v) && isNonEmptyString(v.path) && isNonEmptyString(v.name) && isOptionalString(v.branch);

export function isFoldersResponse(v: unknown): v is FoldersResponse {
  return isRecord(v) && Array.isArray(v.folders) && v.folders.every(isFolder);
}

const isPrice = (v: unknown): boolean =>
  isRecord(v) && [v.input, v.output].every((each) => typeof each === "number" && each >= 0);

function isModelChoice(v: unknown): v is ModelChoice {
  if (!isRecord(v) || ![v.id, v.name, v.provider].every(isNonEmptyString)) return false;
  if (!isBoolean(v.isFree) || !Array.isArray(v.levels)) return false;
  return v.levels.every(isNonEmptyString) && (v.price === undefined || isPrice(v.price));
}

export function isModelsResponse(v: unknown): v is ModelsResponse {
  return isRecord(v) && Array.isArray(v.models) && v.models.every(isModelChoice);
}

export function isNotificationSettings(v: unknown): v is NotificationSettings {
  return isRecord(v) && isBoolean(v.isOn) && [v.server, v.topic].every(isNonEmptyString);
}

const MAX_LINK_CHARS = 200;
/** Cockpit itself, or a project in Expo Go. A message must never open anything else. */
const APP_LINK = /^(?:cockpit:\/\/\/?|exps?:\/\/[a-z0-9.:@/_-]+\/--\/)$/i;

export function isSetNotificationsRequest(v: unknown): v is SetNotificationsRequest {
  if (!isRecord(v)) return false;
  const { isOn, link } = v;
  if (isOn === undefined && link === undefined) return false;
  if (isOn !== undefined && !isBoolean(isOn)) return false;
  if (link === undefined) return true;
  return isString(link) && link.length <= MAX_LINK_CHARS && APP_LINK.test(link);
}

const isRule = (v: unknown): v is Rule =>
  isRecord(v) &&
  [v.id, v.cwd, v.command].every(isNonEmptyString) &&
  isAgentKind(v.agent) &&
  isSeq(v.createdAt);

export function isRulesResponse(v: unknown): v is RulesResponse {
  return isRecord(v) && Array.isArray(v.rules) && v.rules.every(isRule);
}

export function isInboxSnapshot(v: unknown): v is InboxSnapshot {
  if (!isRecord(v)) return false;
  if (!isNonEmptyString(v.daemonId) || !isSeq(v.seq)) return false;
  if (!Array.isArray(v.sessions) || !v.sessions.every(isSession)) return false;
  if (!Array.isArray(v.approvals)) return false;
  if (!v.approvals.every((a) => isApproval(a) && a.status === "pending")) return false;
  return isAgentHealthMap(v.agents);
}

export function isItemsPage(v: unknown): v is ItemsPage {
  if (!isRecord(v) || !isSeq(v.seq)) return false;
  return Array.isArray(v.items) && v.items.every(isTimelineItem) && isBoolean(v.hasMore);
}

export function isClientFrame(v: unknown): v is ClientFrame {
  if (!isRecord(v)) return false;
  switch (v.type) {
    case "resume":
      return isSeq(v.lastSeq);
    case "ping":
      return true;
    case "presence":
      return isBoolean(v.foreground) && isOptionalString(v.sessionId);
    default:
      return false;
  }
}
