// A phone for tests. It talks to a real server, follows the rules in PLAN.md 7.2, and uses the app's own
// reducer.
import {
  type ClientFrame,
  type DaemonEvent,
  isInboxSnapshot,
  isItemsPage,
  isServerFrame,
  type ServerFrame,
} from "@cockpit/protocol";
import {
  type AppState,
  applyEvent,
  initialState,
} from "../../../../apps/mobile/src/state/reducer.ts";
import { openSocket } from "../../src/util/socket.ts";

/** What can be compared: no empty lists, and no approvals that are already closed. */
export function view(state: Pick<AppState, "sessions" | "itemsBySession" | "approvals">) {
  return JSON.parse(
    JSON.stringify({
      sessions: state.sessions,
      items: Object.fromEntries(
        Object.entries(state.itemsBySession).filter(
          ([id, items]) => items.length > 0 && state.sessions[id],
        ),
      ),
      approvals: Object.values(state.approvals)
        .filter((a) => a.status === "pending")
        .map((a) => a.id)
        .sort(),
    }),
  );
}

export class Phone {
  state: AppState = initialState();
  daemonId = "";
  /** Everything the daemon sent, oldest first. */
  readonly frames: ServerFrame[] = [];
  /** How often everything had to be loaded again. */
  reloads = 0;
  private socket: Bun.WebSocket | null = null;
  /** The seq that the items of each open session were loaded at. */
  private readonly loaded = new Map<string, number>();
  /** Events that came in while a snapshot was loading. */
  private held: DaemonEvent[] | null = null;
  private loading: Promise<void> = Promise.resolve();
  private readonly waiting = new Set<() => void>();

  constructor(
    /** For example `http://127.0.0.1:4318`. */
    private readonly base: string,
    private readonly token: string,
  ) {}

  /** Resolves once the phone has caught up. */
  async connect(): Promise<void> {
    await this.dial();
    this.say({ type: "resume", lastSeq: this.state.lastSeq });
    await this.caughtUp();
  }

  /** Connects, and waits for the greeting. Does not ask for events yet. */
  async dial(): Promise<void> {
    const socket = openSocket(this.base, this.token);
    this.socket = socket;
    const before = this.frames.length;
    socket.onmessage = ({ data }) => {
      // Nothing more may arrive from a connection that was dropped.
      if (this.socket === socket) this.take(JSON.parse(String(data)));
    };
    await new Promise<void>((resolve, reject) => {
      socket.onerror = () => reject(new Error("could not connect"));
      void this.until(() => this.frames.length > before).then(resolve);
    });
  }

  /** As when the network goes away. */
  drop(): void {
    this.socket?.terminate();
    this.socket = null;
    this.held = null;
  }

  /** Resolves with the code that the daemon closed the connection with. */
  closed(): Promise<number> {
    const { socket } = this;
    if (!socket) throw new Error("not connected");
    return new Promise((resolve) => {
      socket.onclose = ({ code }) => resolve(code);
    });
  }

  say(frame: ClientFrame): void {
    this.raw(JSON.stringify(frame));
  }

  raw(data: string | Uint8Array<ArrayBuffer>): void {
    this.socket?.send(data);
  }

  /** Waits for everything that the daemon sent up to now. */
  async caughtUp(): Promise<void> {
    const beats = () => this.frames.filter((frame) => frame.type === "heartbeat").length;
    const before = beats();
    this.say({ type: "ping" });
    await this.until(() => beats() > before);
    await this.loading;
  }

  /** Resolves as soon as the condition holds. Checks after every frame. */
  until(what: () => unknown): Promise<void> {
    return new Promise((resolve) => {
      const check = () => {
        if (!what()) return;
        this.waiting.delete(check);
        resolve();
      };
      this.waiting.add(check);
      check();
    });
  }

  /** Loads the timeline of a session, and follows it from then on. */
  async openSession(id: string): Promise<void> {
    const page = await this.get(`/v1/sessions/${id}/items?limit=200`);
    if (!isItemsPage(page)) throw new Error("that is not a page of items");
    this.loaded.set(id, page.seq);
    this.state = {
      ...this.state,
      itemsBySession: { ...this.state.itemsBySession, [id]: page.items },
    };
  }

  async get(path: string): Promise<unknown> {
    const headers = { Authorization: `Bearer ${this.token}` };
    return (await fetch(`${this.base}${path}`, { headers })).json();
  }

  private take(frame: unknown): void {
    if (!isServerFrame(frame)) throw new Error("the daemon sent something that makes no sense");
    this.frames.push(frame);
    if (frame.type === "hello") {
      if (this.daemonId !== frame.daemon.id) this.state = initialState();
      this.daemonId = frame.daemon.id;
    } else if (frame.type === "resync") {
      this.held = [];
      this.loading = this.reload(this.held);
    } else if (frame.type !== "heartbeat") {
      if (this.held) this.held.push(frame);
      else this.apply(frame);
    }
    for (const check of [...this.waiting]) check();
  }

  private apply(event: DaemonEvent): void {
    if (event.seq <= this.state.lastSeq) return;
    const itemOf =
      event.type === "item_start" || event.type === "item_end"
        ? event.item.sessionId
        : event.type === "item_delta" || event.type === "item_update"
          ? event.sessionId
          : null;
    const loadedAt = itemOf === null ? 0 : this.loaded.get(itemOf);
    const isNew = loadedAt !== undefined && event.seq > loadedAt;
    this.state = isNew ? applyEvent(this.state, event) : { ...this.state, lastSeq: event.seq };
  }

  private async reload(held: DaemonEvent[]): Promise<void> {
    this.reloads++;
    const snapshot = await this.get("/v1/snapshot");
    if (!isInboxSnapshot(snapshot)) throw new Error("that is not a snapshot");
    // The connection was lost meanwhile. The next one starts again from the old state.
    if (this.held !== held) return;
    const { seq, sessions, approvals, agents } = snapshot;
    const before = this.state;
    this.state = {
      ...initialState(),
      lastSeq: seq,
      agents,
      sessions: Object.fromEntries(sessions.map((s) => [s.id, s])),
      approvals: Object.fromEntries(approvals.map((a) => [a.id, a])),
    };
    for (const id of this.loaded.keys()) {
      if (this.state.sessions[id]) await this.openSession(id);
      if (this.held !== held) {
        this.state = before;
        return;
      }
    }
    this.held = null;
    for (const event of held) this.apply(event);
  }
}
