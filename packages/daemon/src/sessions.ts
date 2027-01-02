// Starts agents, passes messages to them and lets go of idle ones. Spec: PLAN.md 7.6, 7.8 and M1-05.
import { realpathSync, statSync } from "node:fs";
import { basename, relative, sep } from "node:path";
import {
  type AgentKind,
  type Approval,
  type ApprovalMode,
  type CreateSessionInput,
  type Folder,
  type ModelChoice,
  newClientMsgId,
  newItemId,
  newSessionId,
  type ResolveApprovalInput,
  type SendMessageInput,
  type Session,
  type SetModelRequest,
} from "@cockpit/protocol";
import type { AdapterRegistry } from "./adapters/registry.ts";
import type { AdapterSink, AgentEvent, AttachedSession, SendResult } from "./adapters/types.ts";
import type { ApprovalManager } from "./approvals.ts";
import { CockpitError, NotDeliveredError } from "./errors.ts";
import { findFolders } from "./folders.ts";
import { type Hub, type Schedule, sessionIdOf, withTimer } from "./hub.ts";
import { Fresh } from "./util/fresh.ts";
import type { Logger } from "./util/log.ts";

/** How often to look for sessions that have been idle for too long. */
export const SWEEP_MS = 60_000;
/** How long the lists for a new session are used before they are made again. */
const CHOICES_MS = 30_000;
const TITLE_CHARS = 60;
const LAST_LINE_CHARS = 200;
const RESTARTED = "Cockpit restarted during this run.";
const DENY: ResolveApprovalInput = { decision: "deny" };

/** What can change while the daemon runs. */
export interface SessionLimits {
  /** Agents may only start inside these folders. */
  roots: string[];
  maxAttached: number;
  /** 0 keeps idle sessions open for good. */
  idleDetachMinutes: number;
}

export interface SessionManagerOptions extends SessionLimits {
  hub: Hub;
  approvals: ApprovalManager;
  adapters: AdapterRegistry;
  log: Logger;
  schedule?: Schedule;
  now?: () => number;
}

/** One open agent, or one that is being opened. */
interface Entry {
  readonly id: string;
  /** Null while the agent is starting. */
  session: AttachedSession | null;
  ready: Promise<AttachedSession>;
  /** How many callers are using it now. It is not let go of meanwhile. */
  users: number;
  stopping: Promise<{ clearedQueue: string[] }> | null;
  quietSince: number;
}

function shorten(text: string, limit: number): string {
  const chars = [...text];
  return chars.length <= limit ? text : `${chars.slice(0, limit - 1).join("")}…`;
}

const lines = (text: string): string[] =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");

function isInside(folder: string, root: string): boolean {
  const path = relative(root, folder);
  return path !== ".." && !path.startsWith(`..${sep}`);
}

/** The folder's real path. Links are followed first, so none can lead out of the allowed roots. */
export function checkFolder(folder: string, roots: string[]): string {
  const real = (path: string): string | null => {
    try {
      const found = realpathSync(path);
      return statSync(found).isDirectory() ? found : null;
    } catch {
      return null;
    }
  };
  const found = folder.startsWith("/") ? real(folder) : null;
  if (found === null) throw new CockpitError("bad_request", "That folder does not exist.");
  const allowed = roots.map(real).some((root) => root !== null && isInside(found, root));
  if (!allowed) {
    throw new CockpitError("bad_request", "That folder is outside the ones Cockpit may use.");
  }
  return found;
}

const beingDeleted = () => new CockpitError("conflict", "This chat is being deleted.");

const titleOf = (text: string): string => shorten(text, TITLE_CHARS);

export class SessionManager {
  private options: SessionManagerOptions;
  private readonly hub: Hub;
  private readonly approvals: ApprovalManager;
  private readonly log: Logger;
  private readonly schedule: Schedule;
  private readonly now: () => number;
  private readonly entries = new Map<string, Entry>();
  /** Agents that are closing. The same session must not be opened again before that is done. */
  private readonly closing = new Map<string, Promise<void>>();
  /** Sessions that are being deleted. They must not be opened again. */
  private readonly deleting = new Set<string>();
  private folderList: Fresh<Folder[]>;
  private readonly modelLists = new Map<AgentKind, Fresh<ModelChoice[]>>();
  private cancelSweep: () => void;
  private down = false;

  constructor(options: SessionManagerOptions) {
    this.options = options;
    this.hub = options.hub;
    this.approvals = options.approvals;
    this.log = options.log;
    this.schedule = options.schedule ?? withTimer;
    this.now = options.now ?? Date.now;
    this.folderList = this.listFolders();
    this.cancelSweep = this.planSweep();
  }

  configure(limits: SessionLimits): void {
    this.options = { ...this.options, ...limits };
    this.folderList = this.listFolders();
  }

  /** Where a session may start. */
  folders(): Promise<Folder[]> {
    return this.folderList.get();
  }

  async models(agent: AgentKind): Promise<ModelChoice[]> {
    const adapter = this.options.adapters.get(agent);
    const load = async () => (await adapter.models()).models;
    const list = this.modelLists.get(agent) ?? new Fresh(load, CHOICES_MS, this.now);
    this.modelLists.set(agent, list);
    return list.get();
  }

  /** For the start of the daemon: no agent is open, whatever the database says. */
  recover(): void {
    for (const { id, status } of this.hub.inboxSnapshot().sessions) {
      this.interrupt(id);
      // A failure stays visible. It is not open either, and a message opens it again.
      if (status !== "closed" && status !== "error") {
        this.hub.emit({ type: "session_status", sessionId: id, status: "closed" });
      }
    }
  }

  /** Starts an agent, or opens one of its earlier sessions. */
  async create(input: CreateSessionInput): Promise<Session> {
    const adapter = this.options.adapters.get(input.agent);
    this.refusePictures(input.images);
    const cwd = checkFolder(input.cwd, this.options.roots);
    const nativeId = input.mode === "resume" ? input.nativeId : undefined;
    if (input.mode === "resume" && !nativeId) {
      throw new CockpitError("bad_request", "Say which session to resume.");
    }
    const known = this.find(
      ({ agent, nativeId: id }) => agent === adapter.agent && id === nativeId,
    );
    const session = known ?? this.add({ ...input, cwd }, nativeId);
    try {
      this.done(await this.open(session.id));
    } catch (error) {
      if (!known) this.hub.emit({ type: "session_removed", sessionId: session.id });
      throw error;
    }
    if (input.prompt?.trim()) {
      const message = { clientMsgId: newClientMsgId(), text: input.prompt, disposition: "auto" };
      try {
        await this.send(session.id, message as Omit<SendMessageInput, "sessionId">);
      } catch (error) {
        // The session is there, so the person can send the message again from it.
        this.log.error("could not send the first message", { sessionId: session.id, error });
        this.fail(session.id, "The first message could not be sent.");
      }
    }
    return this.get(session.id);
  }

  /** A closed session is opened again first. */
  async send(id: string, message: Omit<SendMessageInput, "sessionId">): Promise<SendResult> {
    this.get(id);
    this.refusePictures(message.images);
    if (this.entries.get(id)?.stopping) {
      throw new CockpitError("conflict", "The run is being stopped. Try again in a moment.");
    }
    const entry = await this.open(id);
    const { text, clientMsgId, disposition } = message;
    try {
      const agent = await entry.ready;
      const result = await agent.send({ text, clientMsgId, disposition });
      this.nameAfter(id, text, agent);
      return result;
    } catch (error) {
      if (!(error instanceof NotDeliveredError)) throw error;
      throw new CockpitError("agent_unavailable", "The agent did not get your message.");
    } finally {
      this.done(entry);
    }
  }

  /** Stops the run and drops what was queued. Nothing that waited for a yes will happen. */
  async stop(id: string): Promise<{ clearedQueue: string[] }> {
    this.get(id);
    const entry = this.entries.get(id);
    if (!entry) return { clearedQueue: [] };
    entry.stopping ??= this.stopRun(entry).finally(() => {
      entry.stopping = null;
    });
    return entry.stopping;
  }

  async attach(id: string): Promise<Session> {
    this.get(id);
    this.done(await this.open(id));
    return this.get(id);
  }

  /** Stops the run, if there is one, and closes the agent. The history stays. */
  async detach(id: string): Promise<void> {
    this.get(id);
    const entry = this.entries.get(id);
    if (!entry) return;
    await this.stop(id);
    if (this.entries.get(id) === entry) await this.release(entry);
  }

  /**
   * For good: its run, what Cockpit saved and what the agent saved. Nothing that waited for a yes
   * will happen. If the agent's part can't be deleted, the session stays, so that it can be tried
   * again.
   */
  async delete(id: string): Promise<void> {
    const session = this.get(id);
    if (this.deleting.has(id)) throw beingDeleted();
    this.deleting.add(id);
    try {
      const entry = this.entries.get(id);
      if (entry) await this.release(entry);
      else await this.closing.get(id);
      // It may have got its name only while it was starting.
      const { nativeId } = this.hub.getSession(id) ?? session;
      if (nativeId) await this.options.adapters.get(session.agent).forget(nativeId);
      // One that was only just starting is removed by its own failure.
      const isLeft = this.hub.getSession(id) !== null;
      if (isLeft && !this.hub.emit({ type: "session_removed", sessionId: id })) {
        throw new Error("the session could not be removed");
      }
    } catch (error) {
      this.log.error("could not delete a session", { sessionId: id, error });
      throw new CockpitError("internal", "This chat could not be deleted.");
    } finally {
      this.deleting.delete(id);
    }
  }

  /** From now on. What is being asked already still waits for its answer. */
  setMode(id: string, approvalMode: ApprovalMode): Session {
    this.get(id);
    if (!this.hub.emit({ type: "session_patch", sessionId: id, patch: { approvalMode } })) {
      throw new CockpitError("internal", "This could not be saved.");
    }
    return this.get(id);
  }

  /** A closed session is opened first. What the agent made of it is in the result. */
  async setModel(id: string, wanted: SetModelRequest): Promise<Session> {
    const { model, thinking } = wanted;
    this.get(id);
    const entry = await this.open(id);
    try {
      const agent = await entry.ready;
      await agent.configure({ ...(model ? { model } : {}), ...(thinking ? { thinking } : {}) });
    } finally {
      this.done(entry);
    }
    return this.get(id);
  }

  /** True only for the stand-in agent. */
  isFake(agent: AgentKind): boolean {
    return this.options.adapters.get(agent).isFake === true;
  }

  /** For the approval manager: hands an answer to the agent that asked. */
  async deliver(approval: Approval, answer: ResolveApprovalInput): Promise<void> {
    const agent = this.entries.get(approval.sessionId)?.session;
    if (!agent) throw new NotDeliveredError("the session is not open");
    await agent.resolve(approval, answer);
  }

  /** Closes every agent. Nothing can be opened after this. */
  async shutdown(): Promise<void> {
    this.down = true;
    this.cancelSweep();
    const closed = [...this.entries.values()].map((entry) => {
      this.interrupt(entry.id);
      return this.release(entry);
    });
    await Promise.all(closed);
    await Promise.all(this.closing.values());
  }

  private listFolders(): Fresh<Folder[]> {
    const { roots } = this.options;
    return new Fresh(() => findFolders(roots), CHOICES_MS, this.now);
  }

  private get(id: string): Session {
    const session = this.hub.getSession(id);
    if (!session) throw new CockpitError("not_found", "This session is no longer available.");
    return session;
  }

  /** A chat that started empty is called like its folder, until the first message says more. */
  private nameAfter(id: string, text: string, agent: AttachedSession): void {
    const session = this.hub.getSession(id);
    const [line] = lines(text);
    if (!session || !line || session.title !== titleOf(basename(session.cwd))) return;
    const title = titleOf(line);
    this.hub.emit({ type: "session_patch", sessionId: id, patch: { title } });
    // The message has arrived, so this may neither hold it up nor fail it.
    agent.configure({ title }).catch((error: unknown) => {
      this.log.warn("could not name a session", { sessionId: id, error });
    });
  }

  private find(matches: (session: Session) => boolean): Session | undefined {
    return this.hub.inboxSnapshot().sessions.find(matches);
  }

  private refusePictures(images: unknown[] | undefined): void {
    if (images?.length) throw new CockpitError("bad_request", "Pictures can't be sent yet.");
  }

  private add(input: CreateSessionInput, nativeId = ""): Session {
    const now = this.now();
    const title = input.title?.trim() || lines(input.prompt ?? "")[0] || basename(input.cwd);
    const session: Session = {
      id: newSessionId(),
      agent: input.agent,
      nativeId,
      title: titleOf(title),
      cwd: input.cwd,
      status: "connecting",
      unread: false,
      createdAt: now,
      updatedAt: now,
      ...(input.model === undefined ? {} : { model: input.model }),
      ...(input.thinking === undefined ? {} : { thinking: input.thinking }),
      approvalMode: input.approvalMode ?? "ask",
    };
    if (!this.hub.emit({ type: "session_upsert", session })) {
      throw new CockpitError("internal", "The session could not be saved.");
    }
    return session;
  }

  private done(entry: Entry): void {
    entry.users--;
    entry.quietSince = this.now();
  }

  /**
   * Returns the open agent, or opens it. Two callers at once get the same one. It stays open until
   * each of them has called `done`.
   */
  private async open(id: string): Promise<Entry> {
    for (;;) {
      if (this.down) throw new CockpitError("agent_unavailable", "Cockpit is stopping.");
      if (this.deleting.has(id)) throw beingDeleted();
      const open = this.entries.get(id);
      if (open) {
        // Before waiting for anything, or it could be closed in between.
        open.users++;
        await open.ready;
        return open;
      }
      const closing = this.closing.get(id);
      if (closing) await closing;
      else if (this.entries.size < this.options.maxAttached) break;
      else await this.release(this.longestQuiet());
    }
    const entry: Entry = {
      id,
      session: null,
      ready: Promise.withResolvers<AttachedSession>().promise,
      users: 1,
      stopping: null,
      quietSince: this.now(),
    };
    this.entries.set(id, entry);
    entry.ready = this.start(entry);
    await entry.ready;
    return entry;
  }

  private async start(entry: Entry): Promise<AttachedSession> {
    const { id } = entry;
    try {
      const session = this.get(id);
      const adapter = this.options.adapters.get(session.agent);
      // Checked each time: the folder may have been replaced by a link since.
      const cwd = checkFolder(session.cwd, this.options.roots);
      this.hub.emit({ type: "session_status", sessionId: id, status: "connecting" });
      const { title, nativeId, model, thinking, approvalMode } = session;
      const agent = await adapter.attach(
        {
          ...{ sessionId: id, cwd, title },
          ...(nativeId === "" ? {} : { nativeId }),
          ...(model === undefined ? {} : { model }),
          ...(thinking === undefined ? {} : { thinking }),
          ...(approvalMode === undefined ? {} : { approvalMode }),
        },
        this.sinkFor(entry),
      );
      const patch = { nativeId: agent.nativeId, updatedAt: this.now() };
      const current = this.entries.get(id) === entry;
      if (!current || !this.hub.emit({ type: "session_patch", sessionId: id, patch })) {
        await agent.detach();
        throw new Error("the session ended while it was being opened");
      }
      entry.session = agent;
      this.hub.emit({ type: "session_status", sessionId: id, status: "idle" });
      return agent;
    } catch (error) {
      this.log.error("could not start an agent", { sessionId: id, error });
      const shown =
        error instanceof CockpitError
          ? error
          : new CockpitError("agent_unavailable", "The agent could not be started.");
      if (this.entries.get(id) === entry) {
        this.entries.delete(id);
        this.fail(id, shown.message);
      }
      throw shown;
    }
  }

  private async stopRun(entry: Entry): Promise<{ clearedQueue: string[] }> {
    const agent = await entry.ready;
    // First, so that a yes that comes in from now on goes nowhere.
    this.approvals.cancelAll(entry.id, "You stopped the run.");
    try {
      return await agent.stop();
    } catch (error) {
      this.log.error("could not stop a run, so the agent is closed", {
        sessionId: entry.id,
        error,
      });
      await this.release(entry);
      return { clearedQueue: [] };
    }
  }

  private async release(entry: Entry): Promise<void> {
    const { id } = entry;
    if (this.entries.get(id) !== entry) return;
    // From here on, anything the agent still says is ignored.
    this.entries.delete(id);
    this.approvals.cancelAll(id, "The session was closed.");
    this.endItems(id);
    this.hub.emit({ type: "session_status", sessionId: id, status: "closed" });
    const closed = (async () => {
      try {
        // One that is still starting notices by itself that it was let go.
        if (entry.session) await entry.session.detach();
        else await entry.ready.catch(() => null);
      } catch (error) {
        this.log.error("could not close an agent", { sessionId: id, error });
      }
    })();
    this.closing.set(id, closed);
    await closed;
    this.closing.delete(id);
  }

  /** For a run that the daemon itself cuts off. */
  private interrupt(id: string): void {
    const status = this.hub.getSession(id)?.status;
    this.approvals.cancelAll(id, RESTARTED);
    this.endItems(id);
    if (status !== "running" && status !== "needs_you") return;
    this.hub.emit({
      type: "item_start",
      item: {
        ...{ id: newItemId(), sessionId: id, createdAt: this.now() },
        ...{ kind: "notice", status: "done" },
        notice: { code: "restarted", text: RESTARTED, severity: "warn" },
      },
    });
  }

  /** Nobody will finish these any more, so they must not look busy for ever. */
  private endItems(sessionId: string): void {
    for (const { seq: _seq, ...item } of this.hub.unfinished(sessionId)) {
      const ended = { ...item, status: "error" } as const;
      this.hub.emit({ type: "item_end", sessionId, itemId: item.id, item: ended });
    }
  }

  private isQuiet(entry: Entry): boolean {
    const status = this.hub.getSession(entry.id)?.status;
    const resting = status === "idle" || status === "error";
    return resting && entry.session !== null && entry.users === 0 && entry.stopping === null;
  }

  private longestQuiet(): Entry {
    const quiet = [...this.entries.values()]
      .filter((entry) => this.isQuiet(entry))
      .sort((a, b) => a.quietSince - b.quietSince)[0];
    if (quiet) return quiet;
    const { size } = this.entries;
    throw new CockpitError("conflict", `All ${size} open sessions are busy. Stop one first.`);
  }

  private planSweep(): () => void {
    return this.schedule(() => {
      this.sweep();
      this.cancelSweep = this.planSweep();
    }, SWEEP_MS);
  }

  private sweep(): void {
    const { idleDetachMinutes } = this.options;
    if (idleDetachMinutes === 0) return;
    const limit = this.now() - idleDetachMinutes * 60_000;
    for (const entry of [...this.entries.values()]) {
      if (this.isQuiet(entry) && entry.quietSince <= limit) void this.release(entry);
    }
  }

  private fail(sessionId: string, error: string): void {
    this.hub.emit({ type: "session_status", sessionId, status: "error", error });
  }

  private sinkFor(entry: Entry): AdapterSink {
    const { id } = entry;
    const isCurrent = () => this.entries.get(id) === entry;
    return {
      emit: (event) => {
        if (!isCurrent()) return;
        if (sessionIdOf(event) === id) this.report(entry, event);
        else this.log.warn("an agent reported about another session", { sessionId: id });
      },
      ask: (approval) => {
        if (!isCurrent()) return;
        if (approval.sessionId !== id || entry.stopping) {
          void this.refuse(entry, approval);
          return;
        }
        this.approvals.open(approval).catch((error: unknown) => {
          this.log.error("could not ask, so the answer is no", { approvalId: approval.id, error });
          return this.refuse(entry, approval);
        });
      },
      withdraw: (approvalId, reason) => {
        if (this.hub.pendingApprovals(id).some((approval) => approval.id === approvalId)) {
          this.approvals.cancel(approvalId, reason);
        }
      },
      exited: (reason) => {
        if (!isCurrent()) return;
        this.entries.delete(id);
        this.approvals.cancelAll(id, "The agent stopped.");
        this.fail(id, reason);
        this.touch(id);
      },
    };
  }

  private async refuse(entry: Entry, approval: Approval): Promise<void> {
    try {
      await (await entry.ready).resolve(approval, DENY);
    } catch (error) {
      this.log.error("could not deny", { approvalId: approval.id, error });
    }
  }

  private report(entry: Entry, event: AgentEvent): void {
    const { id } = entry;
    if (event.type !== "session_status") {
      this.hub.emit(event);
      if (event.type === "item_end" && event.item.kind === "assistant_text") {
        const lastLine = lines(event.item.text ?? "").at(-1);
        if (lastLine) this.touch(id, { lastLine: shorten(lastLine, LAST_LINE_CHARS) });
      }
      return;
    }
    if (event.status === "running") {
      // Open approvals win: the session still needs you.
      if (this.hub.pendingApprovals(id).length > 0) return;
    } else {
      this.approvals.cancelAll(id, "The run ended.");
      entry.quietSince = this.now();
    }
    this.hub.emit(event);
    this.touch(id);
  }

  /** Moves the session up in the list. */
  private touch(sessionId: string, extra: { lastLine?: string } = {}): void {
    const patch = { updatedAt: this.now(), ...extra };
    this.hub.emit({ type: "session_patch", sessionId, patch });
  }
}
