// Live updates for connected phones. Phones only listen here: every action goes through the HTTP API.
// Spec: PLAN.md 7.2, 7.4 and M1-07.
import {
  type DaemonEvent,
  type HelloFrame,
  isClientFrame,
  randomId,
  type ServerFrame,
} from "@cockpit/protocol";
import type { Server, ServerWebSocket, WebSocketHandler } from "bun";
import { CockpitError } from "./errors.ts";
import { type Hub, type Schedule, withTimer } from "./hub.ts";
import type { Device } from "./store.ts";
import type { Logger } from "./util/log.ts";

export const SOCKET_PATH = "/v1/ws";
export const HEARTBEAT_MS = 15_000;
/** A phone with more than this still on its way is too slow. */
export const MAX_BEHIND_BYTES = 1024 * 1024;
/** Beyond this, loading everything again is quicker. It leaves room for what happens meanwhile. */
export const MAX_REPLAY_BYTES = MAX_BEHIND_BYTES / 2;
/** Phones only send short frames. Bun closes the connection on a longer one. */
export const MAX_FRAME_BYTES = 16 * 1024;

export const CLOSE = { stopping: 1001, tooFarBehind: 1013, removed: 4001 } as const;

export interface Connection {
  id: string;
  deviceId: string;
  /** False until the phone said where it left off. Until then it gets no events. */
  live: boolean;
}

export type Socket = Pick<
  ServerWebSocket<Connection>,
  "data" | "send" | "close" | "getBufferedAmount"
>;

export interface SocketOptions {
  hub: Hub;
  log: Logger;
  daemon: HelloFrame["daemon"];
  schedule?: Schedule;
  now?: () => number;
}

export class Sockets {
  private readonly options: SocketOptions;
  private readonly hub: Hub;
  private readonly log: Logger;
  private readonly schedule: Schedule;
  private readonly now: () => number;
  private readonly open = new Set<Socket>();
  private readonly leaveHub: () => void;
  private cancelHeartbeat: () => void;

  constructor(options: SocketOptions) {
    this.options = options;
    this.hub = options.hub;
    this.log = options.log;
    this.schedule = options.schedule ?? withTimer;
    this.now = options.now ?? Date.now;
    this.leaveHub = this.hub.subscribe((event) => this.broadcast(event));
    this.cancelHeartbeat = this.planHeartbeat();
  }

  /** How many phones are connected. */
  get size(): number {
    return this.open.size;
  }

  /** What `Bun.serve` needs. */
  get handler(): WebSocketHandler<Connection> {
    return {
      maxPayloadLength: MAX_FRAME_BYTES,
      open: (socket) => this.opened(socket),
      message: (socket, message) => this.received(socket, message),
      close: (socket) => this.forget(socket),
    };
  }

  /** Turns a request into a connection. The caller has already checked who is asking. */
  upgrade(request: Request, server: Server<Connection>, device: Device): void {
    const data: Connection = { id: randomId(), deviceId: device.id, live: false };
    if (!server.upgrade(request, { data })) {
      throw new CockpitError("bad_request", "This address is only for live updates.");
    }
  }

  opened(socket: Socket): void {
    this.open.add(socket);
    const { agents, seq } = this.hub.inboxSnapshot();
    const { daemon } = this.options;
    this.send(socket, { type: "hello", seq, daemon, agents, time: this.now() });
  }

  received(socket: Socket, message: string | Uint8Array): void {
    // One that we already hung up on can still have frames on the way.
    if (!this.open.has(socket)) return;
    const frame = typeof message === "string" ? parse(message) : undefined;
    if (!isClientFrame(frame)) {
      // A newer app may send more than we know. What it says is left out of the log.
      this.log.warn("skipped a frame from a phone", { deviceId: socket.data.deviceId });
      return;
    }
    if (frame.type === "resume") this.resume(socket, frame.lastSeq);
    else if (frame.type === "ping") this.beat(socket);
    else {
      const session = frame.foreground ? frame.sessionId : undefined;
      this.hub.setOnScreen(socket.data.id, session ?? null);
      this.hub.setInFront(socket.data.id, frame.foreground);
    }
  }

  /** For a phone that was removed: it must learn nothing more. */
  closeDevice(deviceId: string): void {
    for (const socket of [...this.open]) {
      if (socket.data.deviceId === deviceId) {
        this.hangUp(socket, CLOSE.removed, "This phone was removed");
      }
    }
  }

  /** Says goodbye to everyone. */
  stop(): void {
    this.cancelHeartbeat();
    this.leaveHub();
    for (const socket of [...this.open]) {
      this.hangUp(socket, CLOSE.stopping, "Cockpit is stopping");
    }
  }

  /** All in one step, so that no event can slip in between the replay and what comes after it. */
  private resume(socket: Socket, lastSeq: number): void {
    const missed = this.hub.resume(lastSeq);
    if (missed.type === "resync") {
      const { fromSeq, reason } = missed;
      this.send(socket, { type: "resync", fromSeq, reason });
    } else {
      const frames = missed.events.map((event) => JSON.stringify(event));
      const bytes = frames.reduce((sum, frame) => sum + Buffer.byteLength(frame), 0);
      if (bytes > MAX_REPLAY_BYTES) {
        const fromSeq = this.hub.currentSeq;
        this.send(socket, { type: "resync", fromSeq, reason: "too much to replay" });
      } else {
        for (const frame of frames) this.sendText(socket, frame);
      }
    }
    socket.data.live = true;
  }

  private broadcast(event: DaemonEvent): void {
    if (this.open.size === 0) return;
    const text = JSON.stringify(event);
    for (const socket of [...this.open]) {
      if (socket.data.live) this.sendText(socket, text);
    }
  }

  private beat(socket: Socket): void {
    // It carries the newest seq. Before the replay, a phone would take that as having seen it all.
    if (!socket.data.live) return;
    this.send(socket, { type: "heartbeat", seq: this.hub.currentSeq, at: this.now() });
  }

  private planHeartbeat(): () => void {
    return this.schedule(() => {
      for (const socket of [...this.open]) this.beat(socket);
      this.cancelHeartbeat = this.planHeartbeat();
    }, HEARTBEAT_MS);
  }

  private send(socket: Socket, frame: ServerFrame): void {
    this.sendText(socket, JSON.stringify(frame));
  }

  private sendText(socket: Socket, text: string): void {
    if (!this.open.has(socket)) return;
    socket.send(text);
    if (socket.getBufferedAmount() > MAX_BEHIND_BYTES) {
      this.log.warn("a phone is too slow", { deviceId: socket.data.deviceId });
      this.hangUp(socket, CLOSE.tooFarBehind, "Too far behind");
    }
  }

  private hangUp(socket: Socket, code: number, reason: string): void {
    // First, because a phone that reads nothing may take long to notice.
    this.forget(socket);
    socket.close(code, reason);
  }

  private forget(socket: Socket): void {
    this.open.delete(socket);
    this.hub.setOnScreen(socket.data.id, null);
    this.hub.setInFront(socket.data.id, false);
  }
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
