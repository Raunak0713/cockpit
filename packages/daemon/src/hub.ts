// Owns live state: numbers every event, saves it, and sends it to subscribers. Spec: PLAN.md 7.2, M1-03.
import {
  type AgentHealth,
  type AgentKind,
  type Approval,
  applySessionPatch,
  type DaemonEvent,
  type InboxSnapshot,
  type ItemsPage,
  isDaemonEvent,
  type Session,
  type TimelineItem,
} from "@cockpit/protocol";
import type { NewEvent, TextEvent } from "./events.ts";
import type { Store } from "./store.ts";
import type { Logger } from "./util/log.ts";
import { RingBuffer } from "./util/ring.ts";

/** How many seqs to reserve at a time. */
export const SEQ_BLOCK = 1_000;
/** Text that arrives within this time goes out as one event. */
export const JOIN_MS = 30;
/** Streaming text is written to disk at most this often. */
export const SAVE_MS = 250;
export const PAGE_ITEMS = 100;

const SEQ_KEY = "seq_reserved";

export type Subscriber = (event: DaemonEvent) => void;

export type Resume =
  /** Everything the client missed, oldest first. Often nothing. */
  | { type: "replay"; events: DaemonEvent[] }
  /** The client must load its snapshots again. */
  | { type: "resync"; fromSeq: number; reason: string };

/** Runs `work` once after `ms`. Returns a way to cancel it. */
export type Schedule = (work: () => void, ms: number) => () => void;

export interface HubOptions {
  store: Store;
  log: Logger;
  /** How many events to keep for clients that come back. */
  ringSize: number;
  schedule?: Schedule;
}

/** What one event changes in memory. Runs only after the change was saved. */
interface Change {
  event: DaemonEvent;
  apply: () => void;
}

export const withTimer: Schedule = (work, ms) => {
  const timer = setTimeout(work, ms);
  return () => clearTimeout(timer);
};

const unknownAgents = (): Record<AgentKind, AgentHealth> => ({
  pi: { available: false },
  codex: { available: false },
  claude: { available: false },
});

/** Null for an event that is about no session in particular. */
export function sessionIdOf(event: NewEvent): string | null {
  switch (event.type) {
    case "session_upsert":
      return event.session.id;
    case "item_start":
      return event.item.sessionId;
    case "approval_request":
      return event.approval.sessionId;
    case "daemon_status":
      return null;
    default:
      return event.sessionId;
  }
}

const STATUS_AFTER: Partial<Record<string, "expired" | "cancelled">> = {
  expired: "expired",
  cancel: "cancelled",
};

export class Hub {
  private readonly store: Store;
  private readonly log: Logger;
  private readonly schedule: Schedule;
  private readonly ring: RingBuffer<DaemonEvent>;
  private readonly subscribers = new Set<Subscriber>();

  private seq: number;
  private reserved: number;
  private saving = true;

  private readonly sessions = new Map<string, Session>();
  /** Pending ones only, oldest first. */
  private approvals: Approval[];
  private agents = unknownAgents();
  /** Items that are still streaming. Newer than the disk. */
  private readonly live = new Map<string, TimelineItem>();
  /** Which session each connected phone has on screen. */
  private readonly onScreen = new Map<string, string>();
  /** The connected phones that have the app open. */
  private readonly inFront = new Set<string>();

  /** Text that waits to be joined, by session. */
  private readonly waiting = new Map<string, { text: TextEvent; cancel: () => void }>();
  private readonly unsaved = new Set<string>();
  private cancelSave: (() => void) | null = null;
  private readonly outbox: DaemonEvent[] = [];
  private delivering = false;

  constructor(options: HubOptions) {
    this.store = options.store;
    this.log = options.log;
    this.schedule = options.schedule ?? withTimer;
    this.ring = new RingBuffer(options.ringSize);
    const saved = this.store.getKv(SEQ_KEY) ?? "0";
    // Starting again at 0 would make every phone ignore new events.
    if (!/^\d+$/.test(saved)) throw new Error("The saved event counter is damaged");
    this.seq = Number(saved);
    this.reserved = this.seq;
    this.approvals = this.store.pendingApprovals();
    for (const session of this.store.listSessions()) {
      this.sessions.set(session.id, this.withApproval(session, this.approvals));
    }
  }

  get currentSeq(): number {
    return this.seq;
  }

  /** False while the last attempt to save failed. */
  get healthy(): boolean {
    return this.saving;
  }

  subscribe(subscriber: Subscriber): () => void {
    this.subscribers.add(subscriber);
    return () => void this.subscribers.delete(subscriber);
  }

  /**
   * Numbers, saves and sends an event. Nothing is sent if it can't be saved, or if it makes no sense,
   * such as an update to an unknown session. Text may wait a moment to be joined with more text.
   * Returns false if the event was not sent. For text that is not known yet, so it returns true.
   */
  emit(event: NewEvent): boolean {
    if (event.type === "item_delta") {
      this.join(event);
      return true;
    }
    const sessionId = sessionIdOf(event);
    if (sessionId !== null) this.sendWaiting(sessionId);
    if (!this.commit(event)) return false;
    if (sessionId !== null && this.isNews(event)) this.markUnread(sessionId);
    return true;
  }

  getSession(id: string): Session | null {
    return this.sessions.get(id) ?? null;
  }

  /** The ones that wait for an answer, oldest first. */
  pendingApprovals(sessionId: string): Approval[] {
    return this.approvals.filter((a) => a.sessionId === sessionId);
  }

  /** Everything up to `seq`, and nothing after it. */
  inboxSnapshot(): InboxSnapshot {
    return {
      daemonId: this.store.daemonId,
      seq: this.seq,
      sessions: [...this.sessions.values()].sort((a, b) => b.updatedAt - a.updatedAt),
      approvals: [...this.approvals],
      agents: this.agents,
    };
  }

  /** The newest items before `before`, oldest first, with their text up to `seq`. */
  itemsPage(sessionId: string, before: number | null = null, limit = PAGE_ITEMS): ItemsPage {
    const { items, hasMore } = this.store.listItems(sessionId, before, limit);
    return { seq: this.seq, items: items.map((item) => this.live.get(item.id) ?? item), hasMore };
  }

  /** Items that are still streaming, oldest first, also those from before a crash. */
  unfinished(sessionId: string): TimelineItem[] {
    return this.store.streamingItems(sessionId).map((item) => this.live.get(item.id) ?? item);
  }

  /** What a client needs that last saw `lastSeq`. */
  resume(lastSeq: number): Resume {
    const resync = (reason: string): Resume => ({ type: "resync", fromSeq: this.seq, reason });
    if (lastSeq === this.seq) return { type: "replay", events: [] };
    if (lastSeq > this.seq) return resync("ahead of the daemon");
    const oldest = this.ring.oldestSeq();
    if (oldest === null || oldest > lastSeq + 1) return resync("too far behind");
    return { type: "replay", events: this.ring.since(lastSeq).map((entry) => entry.value) };
  }

  /** Call when a phone opens a session, closes it (null), goes to the background or disconnects. */
  setOnScreen(phone: string, sessionId: string | null): void {
    if (sessionId === null) {
      this.onScreen.delete(phone);
      return;
    }
    this.onScreen.set(phone, sessionId);
    this.markRead(sessionId);
  }

  /** Call when a phone opens the app, leaves it or disconnects. */
  setInFront(phone: string, isInFront: boolean): void {
    if (isInFront) this.inFront.add(phone);
    else this.inFront.delete(phone);
  }

  /** Whether somebody has the app open, so that they see what happens without being told. */
  get isWatched(): boolean {
    return this.inFront.size > 0;
  }

  markRead(sessionId: string): void {
    if (this.sessions.get(sessionId)?.unread) {
      this.emit({ type: "session_patch", sessionId, patch: { unread: false } });
    }
  }

  /** Sends and saves everything that waits. Call before closing the store. */
  close(): void {
    for (const sessionId of [...this.waiting.keys()]) this.sendWaiting(sessionId);
    this.saveText();
    this.cancelSave?.();
    this.cancelSave = null;
  }

  private join(event: TextEvent): void {
    const before = this.waiting.get(event.sessionId);
    if (before && before.text.itemId === event.itemId && before.text.channel === event.channel) {
      before.text = { ...before.text, delta: before.text.delta + event.delta };
      return;
    }
    this.sendWaiting(event.sessionId);
    const cancel = this.schedule(() => this.sendWaiting(event.sessionId), JOIN_MS);
    this.waiting.set(event.sessionId, { text: event, cancel });
  }

  private sendWaiting(sessionId: string): void {
    const waiting = this.waiting.get(sessionId);
    if (!waiting) return;
    this.waiting.delete(sessionId);
    waiting.cancel();
    this.commit(waiting.text);
  }

  private commit(input: NewEvent): boolean {
    const seq = this.seq + 1;
    let change: Change | null;
    try {
      this.reserve(seq);
      change =
        input.type === "item_delta"
          ? this.addText(input, seq)
          : this.store.transaction(() => this.save(input, seq));
    } catch (error) {
      this.failed(error);
      return false;
    }
    if (!change) {
      this.log.warn("dropped an event that does not fit", { type: input.type });
      return false;
    }
    if (input.type !== "item_delta") this.saving = true;
    change.apply();
    this.seq = seq;
    this.ring.push(seq, change.event);
    this.send(change.event);
    return true;
  }

  /** After a crash we continue from the saved limit, so no seq is ever used twice. */
  private reserve(seq: number): void {
    if (seq <= this.reserved) return;
    const limit = this.reserved + SEQ_BLOCK;
    this.store.setKv(SEQ_KEY, String(limit));
    this.reserved = limit;
  }

  private addText(input: TextEvent, seq: number): Change | null {
    const item = this.live.get(input.itemId);
    if (item?.sessionId !== input.sessionId) return null;
    return {
      event: { ...input, seq },
      apply: () => {
        this.live.set(item.id, { ...item, text: `${item.text ?? ""}${input.delta}` });
        this.unsaved.add(item.id);
        this.saveSoon();
      },
    };
  }

  /** Writes an event to the store. Returns null if it doesn't fit what we know. */
  private save(input: Exclude<NewEvent, TextEvent>, seq: number): Change | null {
    if (input.type === "item_start" || input.type === "item_end") {
      const known = this.live.get(input.item.id) ?? this.store.getItem(input.item.id);
      const item = structuredClone({ ...input.item, seq: known?.seq ?? seq });
      if (known && known.sessionId !== item.sessionId) return null;
      if (input.type === "item_end" && input.sessionId !== item.sessionId) return null;
      return this.saveItem({ ...input, item, seq } as DaemonEvent, item, input.type === "item_end");
    }

    // A copy, so that nobody can change an event after it was numbered.
    const event = structuredClone({ ...input, seq }) as DaemonEvent;
    if (!isDaemonEvent(event)) return null;
    switch (event.type) {
      case "session_upsert":
        return this.saveSession(event.session, (session) => ({ ...event, session }));
      case "session_status": {
        const { status, lastLine, error } = event;
        // As in the app: an error stays until the status changes to something else.
        const keep = status === "error" ? {} : { error: null };
        return this.patch(event, {
          status,
          ...keep,
          ...(lastLine === undefined ? {} : { lastLine }),
          ...(error === undefined ? {} : { error }),
        });
      }
      case "session_patch": {
        // The hub works this one out from the approvals themselves.
        const { pendingApprovalId: _derived, ...patch } = event.patch;
        return this.patch({ ...event, patch }, patch);
      }
      case "item_update": {
        const item = this.live.get(event.itemId) ?? this.store.getItem(event.itemId);
        if (item?.sessionId !== event.sessionId) return null;
        const { id: _id, sessionId: _session, seq: _seq, ...patch } = event.patch;
        return this.saveItem({ ...event, patch }, { ...item, ...patch }, false);
      }
      case "approval_request":
        return this.openApproval(event);
      case "approval_resolved":
        return this.closeApproval(event);
      case "session_removed":
        return this.removeSession(event);
      case "daemon_status":
        return {
          event,
          apply: () => {
            this.agents = event.agents;
          },
        };
      default:
        return null;
    }
  }

  private saveSession(next: Session, eventFor: (session: Session) => DaemonEvent): Change {
    const session = this.withApproval(next, this.approvals);
    this.store.upsertSession(session);
    return { event: eventFor(session), apply: () => void this.sessions.set(session.id, session) };
  }

  private patch(
    event: Extract<DaemonEvent, { type: "session_status" | "session_patch" }>,
    patch: Parameters<typeof applySessionPatch>[1],
  ): Change | null {
    const session = this.sessions.get(event.sessionId);
    return session ? this.saveSession(applySessionPatch(session, patch), () => event) : null;
  }

  private saveItem(event: DaemonEvent, item: TimelineItem, ended: boolean): Change | null {
    if (!isDaemonEvent(event) || !this.sessions.has(item.sessionId)) return null;
    this.store.upsertItem(item);
    return {
      event,
      apply: () => {
        this.unsaved.delete(item.id);
        if (!ended && item.status === "streaming") this.live.set(item.id, item);
        else this.live.delete(item.id);
      },
    };
  }

  private openApproval(event: Extract<DaemonEvent, { type: "approval_request" }>): Change | null {
    const { approval } = event;
    if (approval.status !== "pending" || !this.sessions.has(approval.sessionId)) return null;
    this.store.insertApproval(approval);
    const approvals = [...this.approvals, approval].sort((a, b) => a.createdAt - b.createdAt);
    return { event, apply: () => this.setApprovals(approvals, approval.sessionId) };
  }

  private closeApproval(event: Extract<DaemonEvent, { type: "approval_resolved" }>): Change | null {
    const open = this.approvals.find((a) => a.id === event.approvalId);
    if (open?.sessionId !== event.sessionId) return null;
    const status = STATUS_AFTER[event.resolution.decision] ?? "resolved";
    const closed = this.store.closeApproval(open.id, status, event.resolution);
    if (!closed?.resolution) return null;
    const approvals = this.approvals.filter((a) => a !== open);
    return {
      // The stored resolution, because that one has no secret answers in it.
      event: { ...event, resolution: closed.resolution },
      apply: () => this.setApprovals(approvals, event.sessionId),
    };
  }

  private removeSession(event: Extract<DaemonEvent, { type: "session_removed" }>): Change | null {
    const { sessionId } = event;
    if (!this.sessions.has(sessionId)) return null;
    this.store.deleteSession(sessionId);
    return {
      event,
      apply: () => {
        this.sessions.delete(sessionId);
        this.approvals = this.approvals.filter((a) => a.sessionId !== sessionId);
        for (const item of [...this.live.values()]) {
          if (item.sessionId !== sessionId) continue;
          this.live.delete(item.id);
          this.unsaved.delete(item.id);
        }
      },
    };
  }

  private setApprovals(approvals: Approval[], sessionId: string): void {
    this.approvals = approvals;
    const session = this.sessions.get(sessionId);
    if (session) this.sessions.set(sessionId, this.withApproval(session, approvals));
  }

  /** `pendingApprovalId` always points at the oldest open approval. */
  private withApproval(session: Session, approvals: Approval[]): Session {
    const oldest = approvals.find((a) => a.sessionId === session.id);
    return applySessionPatch(session, { pendingApprovalId: oldest?.id ?? null });
  }

  private isNews(event: NewEvent): boolean {
    switch (event.type) {
      case "approval_request":
        return true;
      case "session_status":
        return event.status === "error";
      case "item_start":
        return event.item.status !== "streaming" && event.item.kind !== "user_message";
      case "item_end":
        return event.item.kind !== "user_message";
      default:
        return false;
    }
  }

  private markUnread(sessionId: string): void {
    if ([...this.onScreen.values()].includes(sessionId)) return;
    if (this.sessions.get(sessionId)?.unread !== false) return;
    this.commit({ type: "session_patch", sessionId, patch: { unread: true } });
  }

  private saveSoon(): void {
    this.cancelSave ??= this.schedule(() => {
      this.cancelSave = null;
      this.saveText();
    }, SAVE_MS);
  }

  private saveText(): void {
    if (this.unsaved.size === 0) return;
    try {
      this.store.transaction(() => {
        for (const id of this.unsaved) {
          const item = this.live.get(id);
          if (item) this.store.upsertItem(item);
        }
      });
      this.unsaved.clear();
      this.saving = true;
    } catch (error) {
      this.failed(error);
      this.saveSoon();
    }
  }

  private failed(error: unknown): void {
    this.saving = false;
    this.log.error("could not save", { error });
  }

  /** In order, even when a subscriber causes another event while it handles this one. */
  private send(event: DaemonEvent): void {
    this.outbox.push(event);
    if (this.delivering) return;
    this.delivering = true;
    for (let next = this.outbox.shift(); next; next = this.outbox.shift()) {
      for (const subscriber of [...this.subscribers]) {
        try {
          subscriber(next);
        } catch (error) {
          this.log.error("a subscriber failed", { error });
        }
      }
    }
    this.delivering = false;
  }
}
