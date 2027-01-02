// Decides when the phone is told that an agent needs its person or is done. Spec: PLAN.md M5-03.
// A message holds the agent's name and the kind of news, and nothing else about the work.
import type { AgentKind, Approval, DaemonEvent } from "@cockpit/protocol";
import { type Hub, type Schedule, withTimer } from "./hub.ts";
import type { Logger } from "./util/log.ts";

/** Somebody who is quick to answer, or a run that goes on at once, is not worth a message. */
export const WAIT_MS = 3_000;
/** A request that is still open after this is announced once more. */
export const REMIND_MS = 5 * 60_000;
/** The end of a shorter run is not announced: the person is probably still there. */
export const LONG_RUN_MS = 30_000;
/** The least time between two messages about one session. */
export const SPACE_MS = 30_000;
/** How long to wait before each new try. After the last one it is given up. */
export const RETRY_MS = [5_000, 30_000];

export type News = "approval" | "question" | "finished" | "failed";

export interface PushMessage {
  text: string;
  isUrgent: boolean;
  /** Where in the app a tap leads, such as `approval/a_1`. */
  path: string;
}

export interface NotifierOptions {
  hub: Hub;
  log: Logger;
  /** Resolves once the message was handed over. */
  send: (message: PushMessage) => Promise<void>;
  /** Whether the person wants to hear this now. */
  wants: (news: News, agent: AgentKind) => boolean;
  schedule?: Schedule;
  now?: () => number;
}

const TEXT: Record<News, string> = {
  approval: "needs your approval",
  question: "has a question",
  finished: "finished",
  failed: "ran into a problem",
};

const NAME: Record<AgentKind, string> = { pi: "pi", codex: "Codex", claude: "Claude" };

const NEEDS_A_YES: ReadonlyArray<Approval["kind"]> = ["command", "file_change", "permissions"];

/** Something to tell, for as long as it is true. */
interface Plan {
  news: News;
  agent: AgentKind;
  sessionId: string;
  path: string;
  isTrue: () => boolean;
}

export class Notifier {
  private readonly options: NotifierOptions;
  private readonly hub: Hub;
  private readonly schedule: Schedule;
  private readonly now: () => number;
  private readonly leaveHub: () => void;
  /** When each run started, by session. */
  private readonly runs = new Map<string, number>();
  /** When the last message about each session went out. */
  private readonly told = new Map<string, number>();
  private readonly timers = new Set<() => void>();
  private hasStopped = false;

  constructor(options: NotifierOptions) {
    this.options = options;
    this.hub = options.hub;
    this.schedule = options.schedule ?? withTimer;
    this.now = options.now ?? Date.now;
    this.leaveHub = this.hub.subscribe((event) => this.take(event));
  }

  stop(): void {
    this.hasStopped = true;
    this.leaveHub();
    for (const cancel of this.timers) cancel();
    this.timers.clear();
  }

  private take(event: DaemonEvent): void {
    if (event.type === "approval_request") this.asked(event.approval);
    else if (event.type === "session_removed") {
      this.runs.delete(event.sessionId);
      this.told.delete(event.sessionId);
    } else if (event.type === "session_status") {
      const { sessionId, status } = event;
      if (status === "running" || status === "needs_you") {
        if (!this.runs.has(sessionId)) this.runs.set(sessionId, this.now());
        return;
      }
      const startedAt = this.runs.get(sessionId);
      this.runs.delete(sessionId);
      if (status === "error") this.ended(sessionId, "failed");
      else if (status === "idle" && startedAt !== undefined) {
        if (this.now() - startedAt > LONG_RUN_MS) this.ended(sessionId, "finished");
      }
    }
  }

  private asked({ id, sessionId, agent, kind }: Approval): void {
    const plan: Plan = {
      ...{ sessionId, agent, path: `approval/${encodeURIComponent(id)}` },
      news: NEEDS_A_YES.includes(kind) ? "approval" : "question",
      isTrue: () => this.hub.pendingApprovals(sessionId).some((open) => open.id === id),
    };
    this.later(WAIT_MS, () => this.tell(plan));
    this.later(REMIND_MS, () => this.tell(plan));
  }

  private ended(sessionId: string, news: "finished" | "failed"): void {
    const session = this.hub.getSession(sessionId);
    if (!session) return;
    const status = news === "failed" ? "error" : "idle";
    const plan: Plan = {
      ...{ news, sessionId, agent: session.agent },
      path: `session/${encodeURIComponent(sessionId)}`,
      isTrue: () => this.hub.getSession(sessionId)?.status === status,
    };
    this.later(WAIT_MS, () => this.tell(plan));
  }

  /** `tries` counts those that failed. */
  private tell(plan: Plan, tries = 0): void {
    const { news, agent, sessionId, path } = plan;
    // Asked only now, because all of it may have changed while this waited.
    if (!plan.isTrue() || this.hub.isWatched || !this.options.wants(news, agent)) return;
    const wait = (this.told.get(sessionId) ?? Number.NEGATIVE_INFINITY) + SPACE_MS - this.now();
    if (wait > 0) {
      this.later(wait, () => this.tell(plan, tries));
      return;
    }
    const before = this.told.get(sessionId);
    this.told.set(sessionId, this.now());
    const isUrgent = news === "approval" || news === "question";
    const message = { text: `${NAME[agent]} ${TEXT[news]}`, isUrgent, path };
    this.options.send(message).catch((error: unknown) => {
      // Nothing was heard, so it must not hold up the next one.
      if (before === undefined) this.told.delete(sessionId);
      else this.told.set(sessionId, before);
      const pause = RETRY_MS[tries];
      if (pause === undefined) this.options.log.error("could not notify the phone", { error });
      else this.later(pause, () => this.tell(plan, tries + 1));
    });
  }

  private later(ms: number, work: () => void): void {
    // A message that was on its way at the stop may still fail.
    if (this.hasStopped) return;
    const cancel = this.schedule(() => {
      this.timers.delete(cancel);
      work();
    }, ms);
    this.timers.add(cancel);
  }
}
