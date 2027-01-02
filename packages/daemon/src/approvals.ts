// The only way from a question to an answer. Nothing is allowed unless a person said so, or unless
// `allows` knows a reason.
// Spec: PLAN.md 7.5 and M1-04.
import {
  type Approval,
  type ApprovalQuestion,
  type ApprovalResolution,
  isResolveApprovalInput,
  newItemId,
  newRuleId,
  type ResolveApprovalInput,
  type Rule,
  type Session,
} from "@cockpit/protocol";
import { namesSecrets } from "../extensions/cockpit-gate.ts";
import { CockpitError, NotDeliveredError } from "./errors.ts";
import { type Hub, type Schedule, withTimer } from "./hub.ts";
import type { Store } from "./store.ts";
import type { Logger } from "./util/log.ts";
import { looksOnly } from "./util/look-only.ts";
import { redactForLog } from "./util/redact.ts";
import { isPathOutsideRepo, normalizeRisks, riskChipsForApproval } from "./util/risk.ts";
import { isSafeEdit } from "./util/safe-edit.ts";

/** Hands the answer to the agent. Resolves once the agent has it. */
export type Deliver = (approval: Approval, answer: ResolveApprovalInput) => Promise<void>;

export interface ApprovalManagerOptions {
  hub: Hub;
  store: Store;
  log: Logger;
  deliver: Deliver;
  /** Why nobody has to be asked about this, or null. Without it, everything asks. */
  allows?: (approval: Approval, session: Session) => string | null;
  schedule?: Schedule;
  now?: () => number;
}

/** A longer timer than this fires at once. */
export const MAX_TIMER_MS = 2 ** 31 - 1;
const PREVIEW_CHARS = 500;

const wrong = (message: string) => new CockpitError("bad_request", message);
const alreadyClosed = () => new CockpitError("conflict", "This was already answered.");

function fitsQuestion(question: ApprovalQuestion, given: string[] | undefined): boolean {
  if (!given || given.length === 0 || given.some((text) => text.trim() === "")) return false;
  if (!question.multiSelect && given.length > 1) return false;
  if (new Set(given).size !== given.length) return false;
  if (!question.options || question.allowOther) return true;
  const labels = question.options.map((option) => option.label);
  return given.every((text) => labels.includes(text));
}

/** Returns exactly what the agent may be told. Throws if the answer doesn't fit the question. */
export function checkAnswer(approval: Approval, input: unknown): ResolveApprovalInput {
  if (!isResolveApprovalInput(input)) throw wrong("That is not a valid answer.");
  const { decision, message, value, answers } = input;
  if (decision === "deny") return { decision };
  if (decision === "deny_with_message") {
    if (!message?.trim()) throw wrong("Write a message, or deny without one.");
    return { decision, message };
  }

  if (decision === "allow_always" && approval.allowAlways !== true) {
    throw wrong("This can only be allowed once.");
  }
  if (message !== undefined) throw wrong("A message can only go with a denial.");
  const takesValue = ["select", "input", "editor"].includes(approval.kind);
  if (!takesValue && value !== undefined) throw wrong("This question does not take a value.");
  if (approval.kind !== "question" && answers !== undefined) {
    throw wrong("This question does not take a list of answers.");
  }

  if (takesValue) {
    if (value === undefined) throw wrong("An answer is missing.");
    if (approval.kind === "select" && !approval.options?.includes(value)) {
      throw wrong("That is not one of the options.");
    }
    return { decision, value };
  }
  if (approval.kind === "question") {
    const questions = approval.questions ?? [];
    if (questions.length === 0) throw wrong("There is no question to answer.");
    const given = new Map(Object.entries(answers ?? {}));
    const fits = questions.every((question) => fitsQuestion(question, given.get(question.id)));
    if (!fits || given.size !== questions.length) throw wrong("The answers do not fit.");
    return { decision, answers: Object.fromEntries(given) };
  }
  return { decision };
}

/** Adds our own labels to the agent's. Never removes one. */
function withRisk(approval: Approval, session: Session | null): Approval {
  const found = [...approval.risk, ...riskChipsForApproval(approval)];
  if (session) {
    found.push(...riskChipsForApproval(approval, session.cwd));
    if (approval.cwd && isPathOutsideRepo(approval.cwd, session.cwd)) found.push("outside_repo");
  }
  const risk = normalizeRisks(found);
  const destructive = approval.destructive === true || risk.includes("destructive");
  return { ...approval, risk, destructive };
}

function preview(approval: Approval): string {
  const files = approval.files?.map((file) => file.path).join(", ");
  return redactForLog(approval.command ?? files ?? approval.title, PREVIEW_CHARS);
}

/** Parts of a command that can mean something else each time. */
const CHANGES = /[*?[\]$`]/;

/**
 * Whether a yes can be remembered for this exact command in this project. The labels are only hints,
 * but here a person said yes to the command itself, so they only make it stricter.
 */
export function canRemember(approval: Approval, { cwd }: Session): boolean {
  const { kind, command = "", risk } = approval;
  if (kind !== "command" || command.trim() === "" || approval.cwd !== cwd) return false;
  if (approval.destructive) return false;
  if (risk.some((each) => ["destructive", "opaque", "outside_repo"].includes(each))) return false;
  return !CHANGES.test(command) && !namesSecrets(command);
}

/** What may happen without a question, for the daemon. Anything that looks like a risk still asks. */
export function whyAllowed(approval: Approval, { cwd, approvalMode }: Session): string | null {
  const { kind, command = "", files = [], risk } = approval;
  if (approval.cwd !== cwd) return null;
  if (kind === "command" && risk.join() === "runs_command") {
    return looksOnly(command, cwd) ? "only looks" : null;
  }
  const isEdit = kind === "file_change" && risk.join() === "writes_files" && files.length > 0;
  if (!isEdit || approvalMode !== "auto_edits") return null;
  return files.every(({ path }) => isSafeEdit(path, cwd)) ? "auto edits" : null;
}

export class ApprovalManager {
  private readonly hub: Hub;
  private readonly store: Store;
  private readonly log: Logger;
  private readonly deliver: Deliver;
  private readonly allows: NonNullable<ApprovalManagerOptions["allows"]>;
  private readonly schedule: Schedule;
  private readonly now: () => number;
  /** Approvals whose answer is on its way to the agent, or got there but could not be saved. */
  private readonly resolving = new Set<string>();
  private readonly timers = new Map<string, () => void>();

  constructor(options: ApprovalManagerOptions) {
    this.hub = options.hub;
    this.store = options.store;
    this.log = options.log;
    this.deliver = options.deliver;
    this.allows = options.allows ?? (() => null);
    this.schedule = options.schedule ?? withTimer;
    this.now = options.now ?? Date.now;
  }

  /** Puts a question to the person. If it can't be shown or saved, the agent is told no. */
  async open(request: Approval): Promise<void> {
    if (this.store.getApproval(request.id)) {
      this.log.warn("an approval was opened twice", { approvalId: request.id });
      return;
    }
    const session = this.hub.getSession(request.sessionId);
    const labelled = withRisk(request, session);
    const isFit = session !== null && canRemember(labelled, session);
    const approval = isFit ? { ...labelled, allowAlways: true } : labelled;
    // Nothing may be awaited before the question is out, or a stop could miss it.
    if (session && this.isAllowed(approval, session)) return this.allow(approval);
    if (!this.hub.emit({ type: "approval_request", approval })) {
      this.log.error("could not ask, so the answer is no", { approvalId: approval.id });
      try {
        await this.deliver(approval, { decision: "deny" });
      } catch (error) {
        this.log.error("could not deny", { approvalId: approval.id, error });
      }
      return;
    }
    const { sessionId } = approval;
    this.hub.emit({ type: "session_status", sessionId, status: "needs_you" });
    if (approval.timeoutMs !== undefined) this.watch(approval);
  }

  /** The first answer wins. Resolves once the agent has it. */
  async resolve(id: string, input: unknown, deviceId: string): Promise<Approval> {
    const approval = this.store.getApproval(id);
    if (!approval) throw new CockpitError("not_found", "This is no longer available.");
    if (approval.status !== "pending" || this.resolving.has(id)) throw alreadyClosed();
    if (this.isLate(approval)) {
      this.expire(approval);
      throw new CockpitError("conflict", "The time to answer has passed.");
    }
    const answer = checkAnswer(approval, input);

    const forget = this.remember(approval, answer, deviceId);
    this.resolving.add(id);
    try {
      await this.deliver(approval, answer);
    } catch (error) {
      forget();
      this.deliveryFailed(approval, answer, deviceId, error);
      throw new CockpitError("agent_unavailable", "The agent could not be given your answer.");
    }
    if (this.store.getApproval(id)?.status !== "pending") {
      this.audit(approval, "approval.outcome_unknown", deviceId, answer.decision);
      this.resolving.delete(id);
      throw new CockpitError("conflict", "The run was stopped while you answered.");
    }
    if (!this.close(approval, { ...answer, by: "phone", at: this.now() }, deviceId)) {
      throw new CockpitError("internal", "Your answer was sent, but it could not be saved.");
    }
    return this.store.getApproval(id) ?? approval;
  }

  /** For a run that stopped, an agent that exited, or a restart. The agent is not told. */
  cancelAll(sessionId: string, reason: string): void {
    for (const approval of this.hub.pendingApprovals(sessionId)) {
      this.close(approval, { decision: "cancel", message: reason, by: "daemon", at: this.now() });
    }
  }

  /** For when the agent takes one question back. */
  cancel(id: string, reason: string): void {
    const approval = this.store.getApproval(id);
    if (approval?.status !== "pending") return;
    this.close(approval, { decision: "cancel", message: reason, by: "daemon", at: this.now() });
  }

  /** Stops every timer. Call before closing the store. */
  stop(): void {
    for (const cancel of this.timers.values()) cancel();
    this.timers.clear();
  }

  /** False if a person has to be asked. */
  private isAllowed(approval: Approval, session: Session): boolean {
    try {
      const reason = this.allows(approval, session) ?? this.remembered(approval, session);
      // What can't be written down is not allowed silently.
      return reason !== null && this.audit(approval, "approval.auto", undefined, reason);
    } catch (error) {
      this.log.error("could not check if this is allowed", { approvalId: approval.id, error });
      return false;
    }
  }

  private remembered(approval: Approval, session: Session): string | null {
    if (!canRemember(approval, session)) return null;
    const isSame = ({ agent, cwd, command }: Rule) =>
      agent === approval.agent && cwd === session.cwd && command === approval.command;
    return this.store.listRules().some(isSame) ? "always allowed" : null;
  }

  /** Saves the rule that belongs to the answer, if any. Returns how to take it back. */
  private remember(approval: Approval, answer: ResolveApprovalInput, deviceId: string): () => void {
    const session = this.hub.getSession(approval.sessionId);
    if (answer.decision !== "allow_always" || approval.kind !== "command") return () => undefined;
    if (!session || !canRemember(approval, session)) throw wrong("This can only be allowed once.");
    const { agent, command = "" } = approval;
    const id = newRuleId();
    const rule = { id, agent, cwd: session.cwd, command, createdAt: this.now() };
    try {
      this.store.addRule(rule, deviceId);
    } catch (error) {
      this.log.error("could not save a rule", { approvalId: approval.id, error });
      throw new CockpitError("internal", "This could not be remembered. Allow it once instead.");
    }
    return () => void this.store.removeRule(id);
  }

  private async allow(approval: Approval): Promise<void> {
    try {
      await this.deliver(approval, { decision: "allow_once" });
    } catch (error) {
      // Not asked again, because the agent may have acted on it.
      this.log.error("could not allow", { approvalId: approval.id, error });
    }
  }

  private remaining(approval: Approval): number {
    return approval.createdAt + (approval.timeoutMs ?? Number.POSITIVE_INFINITY) - this.now();
  }

  private isLate(approval: Approval): boolean {
    return this.remaining(approval) <= 0;
  }

  private watch(approval: Approval): void {
    const ms = Math.min(Math.max(this.remaining(approval), 0), MAX_TIMER_MS);
    const cancel = this.schedule(() => {
      this.timers.delete(approval.id);
      // An answer that is already on its way counts.
      if (this.resolving.has(approval.id)) return;
      if (this.isLate(approval)) this.expire(approval);
      else this.watch(approval);
    }, ms);
    this.timers.set(approval.id, cancel);
  }

  private expire(approval: Approval): void {
    this.close(approval, { decision: "expired", by: "timeout", at: this.now() });
  }

  /** Never tries again: the agent may have acted on the first answer. */
  private deliveryFailed(
    approval: Approval,
    answer: ResolveApprovalInput,
    deviceId: string,
    error: unknown,
  ): void {
    const { id, sessionId } = approval;
    const unknown = !(error instanceof NotDeliveredError);
    this.log.error("could not deliver an answer", { approvalId: id, error });
    const text = unknown
      ? "Your answer may not have reached the agent. Outcome unknown."
      : "Your answer did not reach the agent, so nothing was allowed.";
    this.audit(
      approval,
      unknown ? "approval.outcome_unknown" : "approval.not_delivered",
      deviceId,
      answer.decision,
    );
    this.hub.emit({
      type: "item_start",
      item: {
        id: newItemId(),
        sessionId,
        kind: "notice",
        createdAt: this.now(),
        status: "done",
        approvalId: id,
        notice: {
          code: unknown ? "approval_outcome_unknown" : "approval_not_delivered",
          text,
          severity: "error",
        },
      },
    });
    // It may have been cancelled in the meantime.
    if (this.store.getApproval(id)?.status === "pending") {
      const resolution = {
        decision: "cancel",
        message: text,
        by: "daemon",
        at: this.now(),
      } as const;
      this.close(approval, resolution, deviceId);
    }
  }

  /** Returns false if it could not be saved. Then it still can't be answered a second time. */
  private close(approval: Approval, resolution: ApprovalResolution, deviceId?: string): boolean {
    const { id, sessionId } = approval;
    const sent = this.hub.emit({
      type: "approval_resolved",
      approvalId: id,
      sessionId,
      resolution,
    });
    if (!sent) return false;
    this.timers.get(id)?.();
    this.timers.delete(id);
    this.resolving.delete(id);
    this.audit(approval, `approval.${resolution.decision}`, deviceId);
    const session = this.hub.getSession(sessionId);
    if (session?.status === "needs_you" && session.pendingApprovalId === undefined) {
      this.hub.emit({ type: "session_status", sessionId, status: "running" });
    }
    return true;
  }

  /** Returns false if it could not be written. */
  private audit(approval: Approval, action: string, deviceId?: string, answer?: string): boolean {
    const detail = answer ? `${answer}: ${preview(approval)}` : preview(approval);
    try {
      this.store.addAudit({
        at: this.now(),
        action,
        sessionId: approval.sessionId,
        approvalId: approval.id,
        detail,
        ...(deviceId === undefined ? {} : { deviceId }),
      });
      return true;
    } catch (error) {
      this.log.error("could not write the audit log", { approvalId: approval.id, error });
      return false;
    }
  }
}
