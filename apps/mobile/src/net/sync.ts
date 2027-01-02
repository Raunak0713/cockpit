// Keeps the phone's picture of the daemon right, whatever gets lost. Spec: PLAN.md 7.2 and M2-05.
import type {
  DaemonEvent,
  InboxSnapshot,
  ItemsPage,
  ServerFrame,
  Session,
} from "@cockpit/protocol";
import { type AppState, applyEvent, initialState } from "../state/reducer.ts";
import { type Schedule, withTimer } from "../util/schedule.ts";

/** Timelines are long, so only the ones opened last are kept. */
export const MAX_OPEN_SESSIONS = 5;
export const RELOAD_WAIT_MS = 2_000;

export interface SyncOptions {
  loadInbox: () => Promise<InboxSnapshot>;
  /** The newest items, or the newest ones from before a seq. */
  loadItems: (sessionId: string, before?: number) => Promise<ItemsPage>;
  onChange: () => void;
  schedule?: Schedule;
}

/** What we hold of one timeline: everything from some item up to now. */
interface Opened {
  /** The seq that it was loaded at. */
  seq: number;
  hasOlder: boolean;
  /** Items that were loaded later have a seq of their own. */
  olderSeqs: Map<string, number>;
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

function itemOf(event: DaemonEvent): string | null {
  if ("item" in event) return event.item.id;
  return "itemId" in event ? event.itemId : null;
}

export class Sync {
  state: AppState = initialState();
  /** False until the phone has seen everything once. */
  hasLoaded = false;
  private readonly options: SyncOptions;
  private readonly schedule: Schedule;
  private daemonId: string | null = null;
  /** The one opened last is at the end. */
  private readonly opened = new Map<string, Opened>();
  /** What happened in a timeline while its older part was loading. */
  private readonly loadingOlder = new Map<string, DaemonEvent[]>();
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
      // If the line breaks, another load can start while the one before it is still ending.
      let reload: Promise<void>;
      do {
        reload = this.reloading;
        await reload;
      } while (reload !== this.reloading);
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

  isOpen(id: string): boolean {
    return this.opened.has(id);
  }

  hasOlder(id: string): boolean {
    return this.opened.get(id)?.hasOlder === true;
  }

  /** Adds the part before what we have. Does nothing if that is already on its way. */
  async loadOlder(id: string): Promise<void> {
    const opened = this.opened.get(id);
    const first = this.state.itemsBySession[id]?.[0];
    if (!opened?.hasOlder || !first || this.loadingOlder.has(id)) return;
    const missed: DaemonEvent[] = [];
    this.loadingOlder.set(id, missed);
    let page: ItemsPage;
    try {
      page = await this.options.loadItems(id, first.seq);
    } finally {
      this.loadingOlder.delete(id);
    }
    // It was closed or loaded again meanwhile, so this page may not fit any more.
    if (this.opened.get(id) !== opened) return;
    const items = [...page.items, ...(this.state.itemsBySession[id] ?? [])];
    this.state = { ...this.state, itemsBySession: { ...this.state.itemsBySession, [id]: items } };
    opened.hasOlder = page.hasMore;
    for (const item of page.items) opened.olderSeqs.set(item.id, page.seq);
    for (const event of missed) {
      const itemId = itemOf(event);
      if (itemId !== null && opened.olderSeqs.has(itemId)) this.applyItem(id, event);
    }
    this.options.onChange();
  }

  /** For what an answer already said about the model, before the line does. */
  setModel({ id, model, modelDisplay, thinking }: Session): void {
    const known = this.state.sessions[id];
    if (!known) return;
    const session = { ...known, model, modelDisplay, thinking };
    this.state = { ...this.state, sessions: { ...this.state.sessions, [id]: session } };
  }

  /** For a chat that an answer already said is deleted, before the line does. */
  removeSession(sessionId: string): void {
    const { lastSeq } = this.state;
    this.state = applyEvent(this.state, { seq: lastSeq, type: "session_removed", sessionId });
    this.opened.delete(sessionId);
    this.opening.delete(sessionId);
  }

  private remember(id: string, page: ItemsPage): void {
    this.opened.delete(id);
    this.opened.set(id, { seq: page.seq, hasOlder: page.hasMore, olderSeqs: new Map() });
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
    this.loadingOlder.get(id)?.push(event);
    this.applyItem(id, event);
  }

  private applyItem(id: string, event: DaemonEvent): void {
    if (this.isNews(id, event)) this.state = applyEvent(this.state, event);
    else this.state = { ...this.state, lastSeq: Math.max(this.state.lastSeq, event.seq) };
  }

  /** Whether an event tells something that the loaded items don't already contain. */
  private isNews(id: string, event: DaemonEvent): boolean {
    const opened = this.opened.get(id);
    const itemId = itemOf(event);
    if (!opened || itemId === null) return false;
    if (event.seq <= (opened.olderSeqs.get(itemId) ?? opened.seq)) return false;
    const first = this.state.itemsBySession[id]?.[0];
    // It belongs to the part that isn't loaded, so it would end up in the wrong place.
    const isOlder = "item" in event && first !== undefined && event.item.seq < first.seq;
    return !(opened.hasOlder && isOlder);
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
    for (const [id, page] of pages) {
      this.opened.set(id, { seq: page.seq, hasOlder: page.hasMore, olderSeqs: new Map() });
    }
    this.hasLoaded = true;
    for (const event of held) this.apply(event);
    this.options.onChange();
  }
}
