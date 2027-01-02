// Cockpit unified protocol types (v1)
// Shared by daemon (Bun) and app (Expo). No runtime deps; pure types.
// Source of truth: docs/COCKPIT_PLAN.md Section 7.1, extended by PLAN.md Section 7.1.

export type AgentKind = "pi" | "codex" | "claude";

export type SessionStatus =
  | "connecting" // adapter is spawning/attaching
  | "idle" // ready, no active turn
  | "running" // turn in progress
  | "needs_you" // blocked on an approval/question
  | "error" // last turn/process failed
  | "closed"; // session removed or agent process gone

export type TurnStatus = "running" | "completed" | "failed" | "aborted";

export type ApprovalMode = "ask" | "auto_edits";

export interface Repo {
  id: string; // stable hash of normalized path
  name: string; // basename, e.g. "crypt"
  path: string; // absolute path on Mac
  branch?: string;
}

export interface Session {
  id: string; // cockpit session id (stable across reconnects)
  agent: AgentKind;
  nativeId: string; // pi session id / codex thread id / claude session id
  title: string; // session name or derived from first prompt
  repo?: Repo;
  cwd: string;
  status: SessionStatus;
  unread: boolean;
  createdAt: number; // epoch ms
  updatedAt: number;
  model?: string; // display id, e.g. "claude-fable-5"
  modelDisplay?: string; // "Claude Fable 5"
  thinking?: string; // pi thinking level / codex effort / claude effort
  contextPct?: number; // 0..100
  contextTokens?: number;
  costUsd?: number;
  pendingApprovalId?: string;
  lastLine?: string;
  error?: string;
  queue?: { steering: string[]; followUp: string[] };
  approvalMode?: ApprovalMode;
}

/** `null` removes an optional field. A missing key leaves the field alone. */
export type SessionPatch = { [K in keyof Session]?: Session[K] | null };

export interface ApprovalQuestion {
  id: string;
  header?: string;
  question: string;
  options?: Array<{ label: string; description?: string }>;
  multiSelect?: boolean;
  allowOther?: boolean;
  isSecret?: boolean;
}

export interface Approval {
  id: string;
  sessionId: string;
  agent: AgentKind;
  createdAt: number;
  kind:
    | "command"
    | "file_change"
    | "permissions"
    | "confirm"
    | "select"
    | "input"
    | "editor"
    | "question";
  title: string;
  message?: string;
  command?: string;
  cwd?: string;
  files?: Array<{ path: string; additions?: number; deletions?: number; diff?: string }>;
  permissions?: Array<{
    resource: string;
    access: "read" | "write" | "network" | "execute" | "deny";
    detail?: string;
  }>;
  options?: string[];
  placeholder?: string;
  prefill?: string;
  risk: Array<
    "runs_command" | "writes_files" | "network" | "destructive" | "outside_repo" | "opaque" // the daemon cannot tell what the command does
  >;
  destructive?: boolean;
  timeoutMs?: number;
  allowAlways?: boolean;
  questions?: ApprovalQuestion[];
  reason?: string; // the agent's own explanation
  status: "pending" | "resolved" | "expired" | "cancelled";
  resolution?: ApprovalResolution;
}

export type ApprovalDecision =
  "allow_once" | "allow_always" | "deny" | "deny_with_message" | "cancel" | "expired";

export interface ApprovalResolution {
  decision: ApprovalDecision;
  message?: string;
  value?: string;
  confirmed?: boolean;
  answers?: Record<string, string[]>; // keyed by question id; never holds an `isSecret` answer
  by: "phone" | "daemon" | "timeout";
  at: number;
}

export type ItemKind =
  | "user_message"
  | "assistant_text"
  | "thinking"
  | "tool_call"
  | "diff"
  | "image"
  | "notice"
  | "error"
  | "approval"
  | "turn_summary";

export interface TimelineItem {
  id: string;
  sessionId: string;
  seq: number;
  kind: ItemKind;
  createdAt: number;
  status?: "streaming" | "done" | "error";
  text?: string;
  durationMs?: number;
  tool?: {
    callId: string;
    name: string;
    rawName?: string;
    title: string;
    subtitle?: string;
    argsPreview?: string;
    resultPreview?: string;
    output?: string;
    truncated?: boolean;
    isError?: boolean;
    /** Why it did not run to its end, if a person decided that. */
    outcome?: "denied" | "stopped";
  };
  diff?: {
    files: Array<{
      path: string;
      additions: number;
      deletions: number;
      hunks?: DiffHunk[];
    }>;
    additions?: number;
    deletions?: number;
  };
  image?: {
    mime: string;
    dataBase64?: string;
    localPath?: string;
    width?: number;
    height?: number;
  };
  notice?: { code: string; text: string; severity: "info" | "warn" | "error" };
  approvalId?: string;
  turnId?: string;
  clientMsgId?: string; // set on user messages sent from a phone
}

export interface DiffHunk {
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  lines: Array<{ type: "ctx" | "add" | "del"; text: string }>;
}

export interface AgentCapabilities {
  steer: boolean;
  followUp: boolean;
  rename: boolean;
  setModel: boolean;
  setThinking: boolean;
  allowAlways: boolean;
  denyMessage: boolean;
}

export interface AgentHealth {
  available: boolean;
  version?: string;
  path?: string;
  authed?: boolean | "unknown";
  detail?: string;
  capabilities?: AgentCapabilities;
}

export type DaemonEvent =
  | { seq: number; type: "session_upsert"; session: Session }
  | {
      seq: number;
      type: "session_status";
      sessionId: string;
      status: SessionStatus;
      lastLine?: string;
      error?: string;
    }
  | { seq: number; type: "session_patch"; sessionId: string; patch: SessionPatch }
  | { seq: number; type: "item_start"; item: TimelineItem }
  | {
      seq: number;
      type: "item_delta";
      sessionId: string;
      itemId: string;
      delta: string;
      channel: "text" | "thinking";
    }
  | {
      seq: number;
      type: "item_update";
      sessionId: string;
      itemId: string;
      patch: Partial<TimelineItem>;
    }
  | { seq: number; type: "item_end"; sessionId: string; itemId: string; item: TimelineItem }
  | { seq: number; type: "approval_request"; approval: Approval }
  | {
      seq: number;
      type: "approval_resolved";
      approvalId: string;
      sessionId: string;
      resolution: ApprovalResolution;
    }
  | { seq: number; type: "session_removed"; sessionId: string }
  | {
      seq: number;
      type: "daemon_status";
      connected: boolean;
      agents: Record<AgentKind, AgentHealth>;
    }
  | { seq: number; type: "heartbeat"; at: number };

export interface HelloFrame {
  type: "hello";
  seq: number;
  daemon: { id: string; name: string; version: string };
  agents: Record<AgentKind, AgentHealth>;
  time: number;
}

export interface ResyncFrame {
  type: "resync";
  fromSeq: number;
  reason?: string;
}

export type ServerFrame = DaemonEvent | HelloFrame | ResyncFrame;

export interface CreateSessionInput {
  agent: AgentKind;
  cwd: string;
  title?: string;
  prompt?: string;
  images?: Array<{ mime: string; base64: string }>;
  model?: string;
  thinking?: string;
  mode?: "new" | "resume";
  nativeId?: string;
  clientReqId?: string; // makes a double tap on Start safe
  approvalMode?: ApprovalMode;
}

export interface SendMessageInput {
  sessionId: string;
  clientMsgId: string;
  text: string;
  images?: Array<{ mime: string; base64: string }>;
  disposition: "auto" | "steer" | "follow_up";
}

/** What the phone sends. The daemon adds `by` and `at` itself. */
export interface ResolveApprovalInput {
  decision: "allow_once" | "allow_always" | "deny" | "deny_with_message";
  message?: string;
  value?: string;
  answers?: Record<string, string[]>; // keyed by question id
}

export interface InboxSnapshot {
  daemonId: string;
  seq: number;
  sessions: Session[];
  approvals: Approval[]; // pending only
  agents: Record<AgentKind, AgentHealth>;
}

export interface ItemsPage {
  seq: number;
  items: TimelineItem[]; // oldest first
  hasMore: boolean;
}

/** Everything a phone may send over the WebSocket. Actions go through REST. */
export type ClientFrame =
  | { type: "resume"; lastSeq: number }
  | { type: "ping" }
  | { type: "presence"; foreground: boolean; sessionId?: string }; // the session on screen, if any
