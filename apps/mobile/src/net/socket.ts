// The live connection to the Mac. It comes back by itself. Spec: PLAN.md 7.4 and M2-04.
import { type ClientFrame, isServerFrame, type ServerFrame } from "@cockpit/protocol";
import { type Schedule, withTimer } from "../util/schedule.ts";

/** `unpaired`: the Mac doesn't know this phone any more, so it has to pair again. */
export type ConnectionStatus = "connecting" | "live" | "reconnecting" | "offline" | "unpaired";

/** How long the Mac may take to greet us. Some networks swallow a connection without an error. */
export const HELLO_MS = 10_000;
/** The Mac says something every 15 seconds. */
export const SILENCE_MS = 35_000;
/** How soon the Mac has to answer when the app comes back to the front. */
export const PROBE_MS = 5_000;
export const STEADY_MS = 30_000;
export const SHORTEST_WAIT_MS = 500;
export const LONGEST_WAIT_MS = 8_000;
export const BEHIND_WAIT_MS = 2_000;
/** From this many failures in a row, we say that the Mac can't be reached. We go on trying. */
export const OFFLINE_AFTER = 3;

const REMOVED = 4001;
const TOO_FAR_BEHIND = 1013;
/** What a WebSocket says when it was cut off. */
const CUT_OFF = 1006;

/** The part of a WebSocket that we use. */
export interface Line {
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number }) => void) | null;
  send: (text: string) => void;
  close: () => void;
}

export interface ConnectionOptions {
  open: () => Line;
  /** Asks the Mac whether it still knows us: a refused WebSocket doesn't tell why. */
  isPaired: () => Promise<boolean>;
  /** The last event that the phone has seen. Asked right after the greeting was handed to `onFrame`. */
  lastSeq: () => number;
  onFrame: (frame: ServerFrame) => void;
  onStatus: (status: ConnectionStatus) => void;
  schedule?: Schedule;
  /** From 0 up to 1. */
  random?: () => number;
}

export class Connection {
  private readonly options: ConnectionOptions;
  private readonly schedule: Schedule;
  private readonly random: () => number;
  private line: Line | null = null;
  private greeted = false;
  private running = false;
  private inFront = true;
  /** The session that the person is looking at. */
  private onScreen: string | null = null;
  private failures = 0;
  private status: ConnectionStatus | null = null;
  private callOffRetry = nothing;
  /** Ends a connection that says nothing. */
  private callOffLimit = nothing;
  private callOffSteady = nothing;

  constructor(options: ConnectionOptions) {
    this.options = options;
    this.schedule = options.schedule ?? withTimer;
    this.random = options.random ?? Math.random;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.show("connecting");
    this.dial();
  }

  stop(): void {
    this.running = false;
    this.callOffRetry();
    this.hangUp();
  }

  /** In the back, iOS stops the app and lets its connections die without telling us. */
  setInFront(inFront: boolean): void {
    if (this.inFront === inFront) return;
    this.inFront = inFront;
    this.sayPresence();
    if (inFront) this.hurry();
    else this.callOffRetry();
  }

  /** Tells the Mac what is being read, so that it doesn't count as unread. */
  setOnScreen(sessionId: string | null): void {
    if (this.onScreen === sessionId) return;
    this.onScreen = sessionId;
    this.sayPresence();
  }

  /** Doesn't wait any longer, and makes sure that a connection we have still works. */
  hurry(): void {
    if (!this.running) return;
    this.failures = 0;
    if (!this.line) this.dial();
    else if (this.greeted) {
      this.say({ type: "ping" });
      this.limit(PROBE_MS);
    }
  }

  private dial(): void {
    this.callOffRetry();
    const line = this.options.open();
    this.line = line;
    line.onmessage = ({ data }) => this.received(data);
    line.onclose = ({ code }) => this.lost(code);
    this.limit(HELLO_MS);
  }

  private received(data: unknown): void {
    if (this.greeted) this.limit(SILENCE_MS);
    const frame = parse(data);
    // A newer daemon may send more than we know.
    if (!isServerFrame(frame)) return;
    this.options.onFrame(frame);
    if (frame.type !== "hello" || this.greeted) return;
    this.greeted = true;
    this.limit(SILENCE_MS);
    this.callOffSteady = this.schedule(() => {
      this.failures = 0;
    }, STEADY_MS);
    this.say({ type: "resume", lastSeq: this.options.lastSeq() });
    // The answer to this tells that we have seen everything.
    this.say({ type: "ping" });
    this.sayPresence();
    this.show("live");
  }

  private lost(code: number): void {
    const { greeted } = this;
    this.hangUp();
    if (code === REMOVED) {
      this.unpaired();
      return;
    }
    this.failures += 1;
    this.show(this.failures >= OFFLINE_AFTER ? "offline" : "reconnecting");
    if (this.inFront) {
      const wait = code === TOO_FAR_BEHIND ? BEHIND_WAIT_MS : this.wait();
      this.callOffRetry = this.schedule(() => this.dial(), wait);
    }
    if (!greeted) void this.askWhy();
  }

  private async askWhy(): Promise<void> {
    if (!(await this.options.isPaired()) && this.running) this.unpaired();
  }

  private unpaired(): void {
    this.stop();
    this.show("unpaired");
  }

  /** Longer after each failure. Random, so that several phones don't all come back at once. */
  private wait(): number {
    const longest = Math.min(LONGEST_WAIT_MS, SHORTEST_WAIT_MS * 2 ** this.failures);
    return SHORTEST_WAIT_MS + this.random() * (longest - SHORTEST_WAIT_MS);
  }

  private limit(ms: number): void {
    this.callOffLimit();
    this.callOffLimit = this.schedule(() => this.lost(CUT_OFF), ms);
  }

  private hangUp(): void {
    this.callOffLimit();
    this.callOffSteady();
    this.greeted = false;
    const { line } = this;
    this.line = null;
    if (!line) return;
    // First, so that it can't tell us about its own end.
    line.onmessage = null;
    line.onclose = null;
    line.close();
  }

  private sayPresence(): void {
    const session = this.onScreen === null ? {} : { sessionId: this.onScreen };
    this.say({ type: "presence", foreground: this.inFront, ...session });
  }

  private say(frame: ClientFrame): void {
    if (this.greeted) this.line?.send(JSON.stringify(frame));
  }

  private show(status: ConnectionStatus): void {
    if (this.status === status) return;
    this.status = status;
    this.options.onStatus(status);
  }
}

const nothing = (): void => undefined;

function parse(data: unknown): unknown {
  try {
    return JSON.parse(String(data));
  } catch {
    return undefined;
  }
}
