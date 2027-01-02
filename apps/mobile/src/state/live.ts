// What the screens show about the Mac, and what they can do there. Spec: PLAN.md M2-05 and M2-06.
import {
  type ApprovalResponse,
  isApproval,
  isInboxSnapshot,
  isItemsPage,
  isRecord,
  type ResolveApprovalInput,
} from "@cockpit/protocol";
import { createStore, type StoreApi } from "zustand/vanilla";
import { type Api, ApiError } from "../net/api.ts";
import { forgetLogin, type Login, loadLogin, type Vault } from "../net/login.ts";
import { Connection, type ConnectionStatus, type Line } from "../net/socket.ts";
import { Sync } from "../net/sync.ts";
import { type Schedule, withTimer } from "../util/schedule.ts";
import { type AppState, initialState } from "./reducer.ts";

/** Changes that come in quick succession are shown together, about once per frame. */
export const SHOW_EVERY_MS = 16;

/** An answer that was given here. It goes away once the daemon confirms that the request is closed. */
export interface Answer {
  isSending: boolean;
  /** Why it did not work, for the person. */
  problem?: string;
}

export interface LiveState {
  /** `opening`: we don't know yet whether this phone is paired. */
  phase: "opening" | "unpaired" | "paired";
  macName: string;
  status: ConnectionStatus;
  /** False until everything was loaded once. */
  hasLoaded: boolean;
  app: AppState;
  /** By the ID of the approval. */
  answers: Record<string, Answer>;
}

export interface LiveOptions {
  vault: Vault;
  api: (login: Login) => Api;
  openLine: (login: Login) => Line;
  schedule?: Schedule;
  random?: () => number;
}

const NOTHING: LiveState = {
  ...{ phase: "opening", macName: "", status: "connecting", hasLoaded: false },
  ...{ app: initialState(), answers: {} },
};

const isApprovalResponse = (v: unknown): v is ApprovalResponse =>
  isRecord(v) && isApproval(v.approval);

interface Link {
  api: Api;
  connection: Connection;
  /** Ends it, and makes sure that nothing it still says is shown. */
  end: () => void;
}

export class Live {
  readonly store: StoreApi<LiveState> = createStore(() => NOTHING);
  private readonly options: LiveOptions;
  private readonly schedule: Schedule;
  private link: Link | null = null;
  private inFront = true;
  private hasStarted = false;

  constructor(options: LiveOptions) {
    this.options = options;
    this.schedule = options.schedule ?? withTimer;
  }

  /** Connects if this phone is paired. Safe to call more than once. */
  async start(): Promise<void> {
    if (this.hasStarted) return;
    this.hasStarted = true;
    // A keychain that can't be read is like an empty one: pairing again helps.
    const login = await loadLogin(this.options.vault).catch(() => null);
    // The person may have been quicker, and paired.
    if (this.store.getState().phase !== "opening") return;
    if (login) this.connect(login);
    else this.store.setState({ phase: "unpaired" });
  }

  /** For a login that is new and already saved. */
  connect(login: Login): void {
    this.link?.end();
    this.store.setState({ ...NOTHING, phase: "paired", macName: login.daemonName });
    const api = this.options.api(login);
    let hasEnded = false;
    let callOffShow: (() => void) | null = null;
    const show = () => {
      callOffShow = null;
      const { state: app, hasLoaded } = sync;
      const isOpen = ([id]: [string, Answer]) => app.approvals[id]?.status === "pending";
      const answers = Object.fromEntries(
        Object.entries(this.store.getState().answers).filter(isOpen),
      );
      this.store.setState({ app, hasLoaded, answers });
    };
    const sync = new Sync({
      loadInbox: () => api.get("/v1/snapshot", isInboxSnapshot),
      loadItems: (id) =>
        api.get(`/v1/sessions/${encodeURIComponent(id)}/items?limit=100`, isItemsPage),
      onChange: () => {
        if (!hasEnded) callOffShow ??= this.schedule(show, SHOW_EVERY_MS);
      },
      schedule: this.schedule,
    });
    const connection = new Connection({
      open: () => this.options.openLine(login),
      isPaired: () => api.isPaired(),
      lastSeq: () => sync.state.lastSeq,
      onFrame: (frame) => sync.take(frame),
      onStatus: (status) => {
        if (status !== "live") sync.lineLost();
        if (status === "unpaired") void this.forget();
        else this.store.setState({ status });
      },
      schedule: this.schedule,
      ...(this.options.random ? { random: this.options.random } : {}),
    });
    const end = () => {
      hasEnded = true;
      callOffShow?.();
      sync.lineLost();
      connection.stop();
    };
    this.link = { api, connection, end };
    connection.setInFront(this.inFront);
    connection.start();
  }

  setInFront(inFront: boolean): void {
    this.inFront = inFront;
    this.link?.connection.setInFront(inFront);
  }

  /** The person doesn't want to wait for the next try. */
  refresh(): void {
    this.link?.connection.hurry();
  }

  /** Sends an answer. What the screens show changes only when the daemon says so. */
  async answer(id: string, input: ResolveApprovalInput): Promise<void> {
    const { link } = this;
    const { answers, app } = this.store.getState();
    if (!link || answers[id]?.isSending || app.approvals[id]?.status !== "pending") return;
    this.note(id, { isSending: true });
    try {
      const path = `/v1/approvals/${encodeURIComponent(id)}/resolve`;
      await link.api.post(path, input, isApprovalResponse);
    } catch (error) {
      const problem = error instanceof ApiError ? error.message : "Something went wrong.";
      if (this.link === link) this.note(id, { isSending: false, problem });
    }
  }

  private note(id: string, answer: Answer): void {
    const { answers, app } = this.store.getState();
    // It may have been closed while the answer was on its way.
    if (app.approvals[id]?.status !== "pending") return;
    this.store.setState({ answers: { ...answers, [id]: answer } });
  }

  /** The Mac removed this phone, so nothing from it may stay here. */
  private async forget(): Promise<void> {
    this.link?.end();
    this.link = null;
    this.store.setState({ ...NOTHING, phase: "unpaired" });
    // If this fails, the Mac says no again at the next start.
    await forgetLogin(this.options.vault).catch(() => undefined);
  }
}
