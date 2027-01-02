// What every agent must offer. Spec: PLAN.md 7.8. Adapters never number events, touch the database or
// know about phones.
import type {
  AgentHealth,
  AgentKind,
  Approval,
  ApprovalMode,
  ModelChoice,
  ResolveApprovalInput,
  SendMessageInput,
  Session,
  SessionPatch,
} from "@cockpit/protocol";
import type { NewEvent } from "../events.ts";

export type Disposition = SendMessageInput["disposition"];

export interface ModelCatalog {
  models: ModelChoice[];
}

/** A session that the agent has on disk. */
export interface NativeSessionRef {
  nativeId: string;
  cwd: string;
  title?: string;
  updatedAt: number;
}

export interface AttachInput {
  sessionId: string;
  /** Already checked: a real folder inside an allowed root. */
  cwd: string;
  title: string;
  /** Continues this session. Without it, a new one starts. */
  nativeId?: string;
  model?: string;
  thinking?: string;
  approvalMode?: ApprovalMode;
}

/** `started`: a run began. `steered` and `queued`: it joins the current one, or waits for its end. */
export type SendResult = "started" | "steered" | "queued";

export interface ConfigurePatch {
  title?: string;
  model?: string;
  thinking?: string;
  approvalMode?: ApprovalMode;
}

/** The parts of a session that an agent may change. */
export type AgentPatch = Pick<
  SessionPatch,
  | "title"
  | "model"
  | "modelDisplay"
  | "thinking"
  | "contextPct"
  | "contextTokens"
  | "costUsd"
  | "queue"
>;

export type AgentEvent =
  | Extract<NewEvent, { type: "item_start" | "item_delta" | "item_update" | "item_end" }>
  | { type: "session_patch"; sessionId: string; patch: AgentPatch }
  /** The daemon works out the other statuses itself. `idle`: the run has fully finished. */
  | {
      type: "session_status";
      sessionId: string;
      status: "running" | "idle" | "error";
      error?: string;
    };

/** How one attached session reports back. Anything about another session is dropped. */
export interface AdapterSink {
  emit(event: AgentEvent): void;
  /** Asks the person. The answer comes through `AttachedSession.resolve`. */
  ask(approval: Approval): void;
  /** The agent no longer needs an answer. */
  withdraw(approvalId: string, reason: string): void;
  /** The agent's process ended by itself. End any open items first. */
  exited(reason: string): void;
}

export interface AttachedSession {
  readonly nativeId: string;
  /** Throws `NotDeliveredError` only if the agent certainly did not get the message. */
  send(input: { text: string; clientMsgId: string; disposition: Disposition }): Promise<SendResult>;
  /** Resolves when the run is over, and has reported `idle`. Returns the messages it dropped. */
  stop(): Promise<{ clearedQueue: string[] }>;
  /** Resolves once the agent has the answer. Throws `NotDeliveredError` as `send` does. */
  resolve(approval: Approval, answer: ResolveApprovalInput): Promise<void>;
  configure(patch: ConfigurePatch): Promise<void>;
  clearQueue(): Promise<{ steering: string[]; followUp: string[] }>;
  /** Ends the process. Does not call `exited`. */
  detach(): Promise<void>;
}

export interface AgentAdapter {
  readonly agent: AgentKind;
  /** For the stand-in agent, which does nothing that matters. */
  readonly isFake?: boolean;
  health(): Promise<AgentHealth>;
  models(cwd?: string): Promise<ModelCatalog>;
  history(cwd?: string): Promise<NativeSessionRef[]>;
  attach(input: AttachInput, sink: AdapterSink): Promise<AttachedSession>;
  /** Deletes what the agent itself saved of a closed session. Fine if there is nothing. */
  forget(nativeId: string): Promise<void>;
  /** Ends every process. */
  shutdown(): Promise<void>;
  /** What to type on the Mac to continue this session. */
  handoffCommand(session: Session): string;
}
