// Keeps the phone's picture of the daemon right, whatever gets lost. Spec: PLAN.md 7.2 and M2-05.
import type { DaemonEvent, InboxSnapshot, ItemsPage, ServerFrame } from "@cockpit/protocol";
import { type AppState, applyEvent, initialState } from "../state/reducer.ts";
import { type Schedule, withTimer } from "../util/schedule.ts";

/** Timelines are long, so only the ones opened last are kept. */
export const MAX_OPEN_SESSIONS = 5;
export const RELOAD_WAIT_MS = 2_000;

export interface SyncOptions {
  loadInbox: () => Promise<InboxSnapshot>;
  loadItems: (sessionId: string) => Promise<ItemsPage>;
  onChange: () => void;
  schedule?: Schedule;
}

/** The session whose timeline an event is about, or null if it is about something else. */
function timelineOf(event: DaemonEvent): string | null {
  switch (event.type) {
    case "item_start":
    case "item_end":
      return event.item.sessionId;
    case "item_delta":
    case "item_update":
      return event.sessionId;
    default:
      return null;
  }
}

export class Sync {
  state: AppState = initialState();
  /** False until the phone has seen everything once. */
  hasLoaded = false;
  private readonly options: SyncOptions;
  private readonly schedule: Schedule;
  private daemonId: string | null = null;
  /** The seq that each open timeline was loaded at. The one opened last is at the end. */
  private readonly opened = new Map<string, number>();
  /** What happened in a timeline while it was loading. */
  private readonly opening = new Map<string, DaemonEvent[]>();
  /** What happened while everything was loading again. Null if nothing is loading. */
  private held: DaemonEvent[] | null = null;
  private reloading: Promise<void> = Promise.resolve();
  /** Counts how often everything was thrown away. */
  private epoch = 0;
  private callOffReload: () => void = () => undefined;

  constructor(options: SyncOptions) {
    this.options = options;
    this.schedule = options.schedule ?? withTimer;
  }

  take(frame: ServerFrame): void {
    if (frame.type === "hello") {
      if (this.daemonId !== frame.daemon.id) this.reset();
      this.daemonId = frame.daemon.id;
      this.state = { ...this.state, agents: frame.agents };
    } else if (frame.type === "resync") {
      this.startReload();
    } else if (frame.type === "heartbeat") {
      // It comes after everything that we missed.
      if (!this.held) this.hasLoaded = true;
    } else {
      if (this.held) this.held.push(frame);
      else this.apply(frame);
    }
    this.options.onChange();
  }

  /** The connection is gone. The next one goes on from what was complete. */
  lineLost(): void {
    this.callOffReload();
    this.held = null;
  }

  /** Loads the newest part of a timeline, and follows it from then on. */
  async openSession(id: string): Promise<void> {
    for (;;) {
      await this.reloading;
      const { epoch } = this;
      const missed: DaemonEvent[] = [];
      this.opening.set(id, missed);
      let page: ItemsPage;
      let isWanted = false;
      try {
        page = await this.options.loadItems(id);
      } finally {
        isWanted = this.opening.get(id) === missed;
        if (isWanted) this.opening.delete(id);
      }
      // The session was removed meanwhile, or is being opened once more.
      if (!isWanted) return;
      // Everything was loaded again meanwhile, so this page may be older than the rest.
      if (epoch !== this.epoch) continue;
      this.remember(id, page);
      for (const event of missed) this.applyItem(id, event);
      this.options.onChange();
      return;
    }
  }

  private remember(id: string, page: ItemsPage): void {
    this.opened.delete(id);
    this.opened.set(id, page.seq);
    const itemsBySession = { ...this.state.itemsBySession, [id]: page.items };
    for (const old of [...this.opened.keys()].slice(0, -MAX_OPEN_SESSIONS)) {
      this.opened.delete(old);
      delete itemsBySession[old];
    }
    this.state = { ...this.state, itemsBySession };
  }

  private apply(event: DaemonEvent): void {
    // A newer daemon may send events that we don't know, even without a seq.
    if (!(event.seq > this.state.lastSeq)) return;
    const id = timelineOf(event);
    if (id === null) {
      this.state = { ...applyEvent(this.state, event), lastSeq: event.seq };
      if (event.type === "session_removed") {
        this.opened.delete(event.sessionId);
        this.opening.delete(event.sessionId);
      }
      return;
    }
    this.opening.get(id)?.push(event);
    this.applyItem(id, event);
  }

  private applyItem(id: string, event: DaemonEvent): void {
    const loadedAt = this.opened.get(id);
    if (loadedAt !== undefined && event.seq > loadedAt) this.state = applyEvent(this.state, event);
    else this.state = { ...this.state, lastSeq: Math.max(this.state.lastSeq, event.seq) };
  }

  private reset(): void {
    this.epoch += 1;
    this.callOffReload();
    this.held = null;
    this.opened.clear();
    this.state = initialState();
    this.hasLoaded = false;
  }

  private startReload(): void {
    this.epoch += 1;
    this.callOffReload();
    const held: DaemonEvent[] = [];
    this.held = held;
    this.reloading = this.reload(held);
  }

  private async reload(held: DaemonEvent[]): Promise<void> {
    let inbox: InboxSnapshot;
    const pages = new Map<string, ItemsPage>();
    try {
      inbox = await this.options.loadInbox();
      for (const id of this.opened.keys()) {
        if (this.held !== held) return;
        if (inbox.sessions.some((session) => session.id === id)) {
          pages.set(id, await this.options.loadItems(id));
        }
      }
    } catch {
      if (this.held !== held) return;
      // The connection may still be fine, so nothing else would start this again.
      this.callOffReload = this.schedule(() => this.startReload(), RELOAD_WAIT_MS);
      return;
    }
    // The connection was lost meanwhile. The next one starts again from the old state.
    if (this.held !== held) return;
    this.held = null;
    this.state = {
      ...initialState(),
      lastSeq: inbox.seq,
      agents: inbox.agents,
      sessions: Object.fromEntries(inbox.sessions.map((s) => [s.id, s])),
      approvals: Object.fromEntries(inbox.approvals.map((a) => [a.id, a])),
      itemsBySession: Object.fromEntries([...pages].map(([id, page]) => [id, page.items])),
    };
    this.opened.clear();
    for (const [id, page] of pages) this.opened.set(id, page.seq);
    this.hasLoaded = true;
    for (const event of held) this.apply(event);
    this.options.onChange();
  }
}
