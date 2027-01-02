// What the screens show about the Mac, and what they can do there. Spec: PLAN.md M2-05 and M2-06.
import {
  type Approval,
  type ApprovalResponse,
  isApproval,
  isFoldersResponse,
  isInboxSnapshot,
  isItemsPage,
  isModelsResponse,
  isNotificationSettings,
  isRecord,
  isRulesResponse,
  isSendMessageResponse,
  isSessionResponse,
  isStopResponse,
  type NotificationSettings,
  type ResolveApprovalInput,
  type Rule,
  type Session,
  type SetModelRequest,
} from "@cockpit/protocol";
import { createStore, type StoreApi } from "zustand/vanilla";
import { type Api, ApiError } from "../net/api.ts";
import { forgetLogin, type Login, loadLogin, type Vault } from "../net/login.ts";
import { Connection, type ConnectionStatus, type Line } from "../net/socket.ts";
import { Sync } from "../net/sync.ts";
import { type Schedule, withTimer } from "../util/schedule.ts";
import type { Form } from "./answer-form.ts";
import type { Choices } from "./new-chat.ts";
import {
  afterError,
  afterReply,
  change,
  type OutMessage,
  remove,
  withCleared,
  withoutShown,
} from "./outbox.ts";
import { type AskPerson, checkPerson } from "./person.ts";
import { type AppState, initialState } from "./reducer.ts";
import { isHighRisk } from "./risk.ts";

/** Changes that come in quick succession are shown together, about once per frame. */
export const SHOW_EVERY_MS = 16;

export const PAGE_ITEMS = 100;
/** How soon a message is sent again if the connection seems fine. */
export const RESEND_MS = 5_000;

export interface NewChat {
  cwd: string;
  model: string;
  thinking?: string;
}

/** The commands that are always allowed. */
export interface Rules {
  state: "loading" | "ready" | "failed";
  /** Why the last thing did not work, for the person. */
  problem?: string;
  list: Rule[];
}

/** Whether and how the Mac sends messages to this phone. */
export interface Notifications {
  state: "loading" | "ready" | "failed";
  settings?: NotificationSettings;
  /** Something about them is being changed or tried. */
  isBusy?: boolean;
  /** Why the last thing did not work, for the person. */
  problem?: string;
  /** The last thing was a test, and it was handed over. */
  wasSent?: boolean;
}

/** What the Mac said about one request, or why it said nothing. */
export interface Found {
  approval?: Approval;
  problem?: string;
}

/** An answer that was given here. It goes away once the daemon confirms that the request is closed. */
export interface Answer {
  isSending: boolean;
  /** Why it did not work, for the person. */
  problem?: string;
}

/** A change of the model or the effort that was made here. */
export interface Switch extends Answer {
  /** What was picked, while the agent hasn't said yet what it made of it. */
  wanted?: SetModelRequest;
}

/** The timeline of the session that is being read. Its items are in `app`. */
export interface Reading {
  sessionId: string;
  state: "loading" | "ready" | "failed";
  hasOlder: boolean;
  isLoadingOlder: boolean;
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
  reading: Reading | null;
  /** Oldest first. */
  outbox: OutMessage[];
  /** Runs that were stopped here, by session, until the Mac says that they ended. */
  stops: Record<string, Answer>;
  /** Chats in which auto edits are being turned on or off here, and why that did not work. */
  modes: Record<string, Answer>;
  /** Chats whose model or effort is being changed here, and why that did not work. */
  switches: Record<string, Switch>;
  /** Chats that are being deleted here, and why that did not work. */
  removals: Record<string, Answer>;
  /** What a new chat can be made of. Null until somebody wants to know. */
  choices: Choices | null;
  /** The new chat that is being started, or why that did not work. */
  starting: Answer | null;
  /** Null until somebody wants to see them. */
  rules: Rules | null;
  /** Null until somebody wants to see them. */
  notifications: Notifications | null;
}

export interface LiveOptions {
  vault: Vault;
  api: (login: Login) => Api;
  openLine: (login: Login) => Line;
  /** For a message. No two may ever be the same. */
  newId: () => string;
  /** Asks the phone for a face or the passcode. */
  askPerson: AskPerson;
  /** The app's own address, which a tap on a notification opens. */
  appLink?: string;
  schedule?: Schedule;
  random?: () => number;
}

const NOTHING: LiveState = {
  ...{ phase: "opening", macName: "", status: "connecting", hasLoaded: false },
  ...{ app: initialState(), answers: {}, reading: null, outbox: [], stops: {} },
  ...{ modes: {}, switches: {}, removals: {} },
  ...{ choices: null, starting: null, rules: null, notifications: null },
};

const problemOf = (error: unknown): string =>
  error instanceof ApiError ? error.message : "Something went wrong.";

const NOTIFICATIONS = "/v1/settings/notifications";
const isNothing = (v: unknown): v is undefined => v === undefined;

const isApprovalResponse = (v: unknown): v is ApprovalResponse =>
  isRecord(v) && isApproval(v.approval);

interface Link {
  api: Api;
  sync: Sync;
  connection: Connection;
  /** Ends it, and makes sure that nothing it still says is shown. */
  end: () => void;
}

export class Live {
  /** What was typed but not sent, by session. */
  readonly drafts = new Map<string, string>();
  /** What was picked and typed for a request, by its ID. Kept until the Mac has the answer. */
  readonly forms = new Map<string, Form>();
  readonly store: StoreApi<LiveState> = createStore(() => NOTHING);
  private readonly options: LiveOptions;
  private readonly schedule: Schedule;
  private link: Link | null = null;
  /** Sessions whose messages are being sent, one after the other. */
  private readonly sending = new Set<string>();
  /** The ID of a new chat that may or may not have reached the Mac. */
  private attempt: { chat: string; clientReqId: string } | null = null;
  private callOffResend: () => void = () => undefined;
  private inFront = true;
  private hasStarted = false;
  private onScreen: string | null = null;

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
    let hasToldLink = false;
    const tellLink = async () => {
      const { appLink: link } = this.options;
      if (link === undefined || hasToldLink) return;
      hasToldLink = true;
      try {
        await api.post(NOTIFICATIONS, { link }, isNotificationSettings);
      } catch {
        // Nobody asked for this, so it is only tried again with the next connection.
        hasToldLink = false;
      }
    };
    let callOffShow: (() => void) | null = null;
    const show = () => {
      callOffShow = null;
      const { state: app, hasLoaded } = sync;
      const isOpen = ([id]: [string, Answer]) => app.approvals[id]?.status === "pending";
      const answers = Object.fromEntries(
        Object.entries(this.store.getState().answers).filter(isOpen),
      );
      const before = this.store.getState();
      const isRunning = ([id]: [string, Answer]) =>
        ["running", "needs_you"].includes(app.sessions[id]?.status ?? "");
      const stops = Object.fromEntries(Object.entries(before.stops).filter(isRunning));
      const outbox = withoutShown(before.outbox, app.itemsBySession);
      this.store.setState({ app, hasLoaded, answers, stops, outbox });
      this.keepReading();
    };
    const sync = new Sync({
      loadInbox: () => api.get("/v1/snapshot", isInboxSnapshot),
      loadItems: (id, before) => {
        const older = before === undefined ? "" : `&before=${before}`;
        const path = `/v1/sessions/${encodeURIComponent(id)}/items?limit=${PAGE_ITEMS}${older}`;
        return api.get(path, isItemsPage);
      },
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
        if (status === "live") {
          this.tryAgain();
          this.sendWaiting();
          void tellLink();
        }
      },
      schedule: this.schedule,
      ...(this.options.random ? { random: this.options.random } : {}),
    });
    const end = () => {
      hasEnded = true;
      callOffShow?.();
      this.callOffResend();
      this.sending.clear();
      this.drafts.clear();
      this.attempt = null;
      this.forms.clear();
      sync.lineLost();
      connection.stop();
    };
    this.link = { api, sync, connection, end };
    connection.setOnScreen(this.onScreen);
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

  /** Loads a session's timeline and follows it, until another one or null is read. */
  read(sessionId: string | null): void {
    if (this.onScreen === sessionId) return;
    this.onScreen = sessionId;
    this.link?.connection.setOnScreen(sessionId);
    this.store.setState({ reading: null });
    this.keepReading();
  }

  /** After a timeline could not be loaded. */
  tryAgain(): void {
    if (this.store.getState().reading?.state !== "failed") return;
    this.store.setState({ reading: null });
    this.keepReading();
  }

  async readOlder(): Promise<void> {
    const { link, onScreen: id } = this;
    const { reading } = this.store.getState();
    if (!link || !id || !reading?.hasOlder || reading.isLoadingOlder) return;
    this.store.setState({ reading: { ...reading, isLoadingOlder: true } });
    // Scrolling up again is the way to try again.
    await link.sync.loadOlder(id).catch(() => undefined);
    if (this.link === link && this.onScreen === id) this.showReading(link.sync, id);
  }

  /** Starts loading what is on screen, if nobody did yet or it was dropped. */
  private keepReading(): void {
    const { link, onScreen: id } = this;
    const { reading, app, hasLoaded } = this.store.getState();
    if (!link || id === null || !hasLoaded || !app.sessions[id]) return;
    if (reading?.state === "ready" && link.sync.isOpen(id)) {
      const hasOlder = link.sync.hasOlder(id);
      if (hasOlder !== reading.hasOlder) this.store.setState({ reading: { ...reading, hasOlder } });
      return;
    }
    if (reading && reading.state !== "ready") return;
    const fresh = { sessionId: id, hasOlder: false, isLoadingOlder: false };
    this.store.setState({ reading: { ...fresh, state: "loading" } });
    const isWanted = () => this.link === link && this.onScreen === id;
    link.sync.openSession(id).then(
      () => isWanted() && this.showReading(link.sync, id),
      () => isWanted() && this.store.setState({ reading: { ...fresh, state: "failed" } }),
    );
  }

  /** The items and what is said about them change together. */
  private showReading(sync: Sync, sessionId: string): void {
    const reading: Reading = {
      ...{ sessionId, state: "ready", hasOlder: sync.hasOlder(sessionId), isLoadingOlder: false },
    };
    const outbox = withoutShown(this.store.getState().outbox, sync.state.itemsBySession);
    this.store.setState({ app: sync.state, reading, outbox });
  }

  /** Sends an answer. What the screens show changes only when the daemon says so. */
  async answer(id: string, input: ResolveApprovalInput): Promise<void> {
    const { link } = this;
    const { answers, app } = this.store.getState();
    const approval = app.approvals[id];
    if (!link || answers[id]?.isSending || approval?.status !== "pending") return;
    this.note(id, { isSending: true });
    const isForGood = input.decision === "allow_always";
    if (isForGood || (input.decision === "allow_once" && isHighRisk(approval))) {
      const question = isForGood
        ? `Always allow "${approval.command ?? approval.title}" in this project?`
        : `Allow "${approval.title}"?`;
      const problem = await checkPerson(this.options.askPerson, question);
      const isOpen = this.store.getState().app.approvals[id]?.status === "pending";
      if (this.link !== link || !isOpen) return;
      if (problem) return this.note(id, { isSending: false, problem });
    }
    try {
      const path = `/v1/approvals/${encodeURIComponent(id)}/resolve`;
      await link.api.post(path, input, isApprovalResponse);
      this.forms.delete(id);
    } catch (error) {
      if (this.link === link) this.note(id, { isSending: false, problem: problemOf(error) });
    }
  }

  /** Asks the Mac about a request that isn't waiting here, such as one from a notification. */
  async findApproval(id: string): Promise<Found> {
    const { link } = this;
    if (!link) return {};
    try {
      const path = `/v1/approvals/${encodeURIComponent(id)}`;
      return { approval: (await link.api.get(path, isApprovalResponse)).approval };
    } catch (error) {
      return { problem: problemOf(error) };
    }
  }

  /** Sends a message. It stays in the outbox until the timeline shows it. */
  send(sessionId: string, text: string, disposition: OutMessage["disposition"]): void {
    if (!this.link || text.trim() === "") return;
    const clientMsgId = this.options.newId();
    const message: OutMessage = {
      ...{ clientMsgId, sessionId, text, disposition, state: "sending" },
    };
    this.store.setState({ outbox: [...this.store.getState().outbox, message] });
    void this.sendNext(sessionId);
  }

  /** For a message that failed. The person decided this, so the Mac must not take it for a repeat. */
  sendAgain(clientMsgId: string): void {
    const message = this.store.getState().outbox.find((each) => each.clientMsgId === clientMsgId);
    if (message?.state !== "failed" && message?.state !== "unsure") return;
    this.discard(clientMsgId);
    this.send(message.sessionId, message.text, message.disposition);
  }

  discard(clientMsgId: string): void {
    this.store.setState({ outbox: remove(this.store.getState().outbox, clientMsgId) });
  }

  /** Stops the run. The session goes on saying that it runs until the Mac says otherwise. */
  async stop(sessionId: string): Promise<void> {
    const { link } = this;
    const { stops, app } = this.store.getState();
    if (!link || stops[sessionId]?.isSending || !app.sessions[sessionId]) return;
    this.store.setState({ stops: { ...stops, [sessionId]: { isSending: true } } });
    let result: Answer | null = null;
    try {
      const path = `/v1/sessions/${encodeURIComponent(sessionId)}/stop`;
      const { clearedQueue } = await link.api.post(path, {}, isStopResponse);
      if (this.link !== link) return;
      const outbox = withCleared(this.store.getState().outbox, sessionId, clearedQueue);
      this.store.setState({ outbox });
    } catch (error) {
      result = { isSending: false, problem: problemOf(error) };
    }
    if (this.link !== link) return;
    const { [sessionId]: _done, ...others } = this.store.getState().stops;
    this.store.setState({ stops: result ? { ...others, [sessionId]: result } : others });
  }

  /** Loads the folders and models. What is there already stays on screen meanwhile. */
  async loadChoices(): Promise<void> {
    const { link } = this;
    if (!link) return;
    const before = this.store.getState().choices;
    const nothing = { folders: [], models: [] };
    if (before?.state !== "ready") {
      this.store.setState({ choices: { ...nothing, state: "loading" }, starting: null });
    } else this.store.setState({ starting: null });
    let choices: Choices;
    try {
      const [{ folders }, { models }] = await Promise.all([
        link.api.get("/v1/folders", isFoldersResponse),
        link.api.get("/v1/agents/pi/models", isModelsResponse),
      ]);
      choices = { state: "ready", folders, models };
    } catch (error) {
      if (before?.state === "ready") return;
      choices = { ...nothing, state: "failed", problem: problemOf(error) };
    }
    if (this.link === link) this.store.setState({ choices });
  }

  async loadRules(): Promise<void> {
    const { link } = this;
    if (!link) return;
    const { rules: before } = this.store.getState();
    if (before?.state !== "ready") this.store.setState({ rules: { state: "loading", list: [] } });
    let rules: Rules;
    try {
      const { rules: list } = await link.api.get("/v1/rules", isRulesResponse);
      rules = { state: "ready", list };
    } catch (error) {
      rules = { state: "failed", list: [], problem: problemOf(error) };
    }
    if (this.link === link) this.store.setState({ rules });
  }

  /** It stays in the list until the Mac has removed it. */
  async removeRule(id: string): Promise<void> {
    const { link } = this;
    if (!link) return;
    let problem: string | undefined;
    try {
      await link.api.remove(`/v1/rules/${encodeURIComponent(id)}`);
    } catch (error) {
      // Somebody else may have removed it already.
      if (!(error instanceof ApiError && error.code === "not_found")) problem = problemOf(error);
    }
    const { rules } = this.store.getState();
    if (this.link !== link || !rules) return;
    const list = problem ? rules.list : rules.list.filter((rule) => rule.id !== id);
    this.store.setState({ rules: { state: rules.state, list, ...(problem ? { problem } : {}) } });
  }

  async loadNotifications(): Promise<void> {
    const { link } = this;
    if (!link) return;
    const before = this.store.getState().notifications;
    if (before?.state !== "ready") this.store.setState({ notifications: { state: "loading" } });
    let notifications: Notifications;
    try {
      const settings = await link.api.get(NOTIFICATIONS, isNotificationSettings);
      notifications = { state: "ready", settings };
    } catch (error) {
      notifications = { state: "failed", problem: problemOf(error) };
    }
    if (this.link === link) this.store.setState({ notifications });
  }

  /** The screen shows the change once the Mac has made it. */
  setNotifications(isOn: boolean): Promise<void> {
    return this.changeNotifications(async ({ api }) => ({
      settings: await api.post(NOTIFICATIONS, { isOn }, isNotificationSettings),
    }));
  }

  testNotifications(): Promise<void> {
    return this.changeNotifications(async ({ api }) => {
      await api.post(`${NOTIFICATIONS}/test`, {}, isNothing);
      return { wasSent: true };
    });
  }

  /** One at a time. */
  private async changeNotifications(
    work: (link: Link) => Promise<Partial<Notifications>>,
  ): Promise<void> {
    const { link } = this;
    const { settings, isBusy } = this.store.getState().notifications ?? {};
    if (!link || !settings || isBusy) return;
    const known: Notifications = { state: "ready", settings };
    this.store.setState({ notifications: { ...known, isBusy: true } });
    const result = await work(link).catch((error: unknown) => ({ problem: problemOf(error) }));
    if (this.link === link) this.store.setState({ notifications: { ...known, ...result } });
  }

  /** Starts a chat and returns its ID, or null if that did not work. */
  async startChat(chat: NewChat): Promise<string | null> {
    const { link } = this;
    if (!link || this.store.getState().starting?.isSending) return null;
    this.store.setState({ starting: { isSending: true } });
    // The same chat keeps its ID, so that trying again can't start a second one.
    const same = JSON.stringify(chat);
    if (this.attempt?.chat !== same) {
      this.attempt = { chat: same, clientReqId: this.options.newId() };
    }
    const { clientReqId } = this.attempt;
    try {
      const body = { ...chat, agent: "pi", clientReqId };
      const { session } = await link.api.post("/v1/sessions", body, isSessionResponse);
      if (this.link !== link) return null;
      this.attempt = null;
      this.store.setState({ starting: null });
      return session.id;
    } catch (error) {
      if (this.link !== link) return null;
      // The Mac can't tell what became of this one, so the next try is the person's decision.
      if (error instanceof ApiError && error.code === "conflict") this.attempt = null;
      this.store.setState({ starting: { isSending: false, problem: problemOf(error) } });
      return null;
    }
  }

  /** Turning it on takes the owner of the phone. The screens show it once the Mac says so. */
  setAutoEdits(sessionId: string, isOn: boolean): Promise<void> {
    return this.change(sessionId, async ({ api }, path, session) => {
      if (isOn) {
        const question = `Let the agent edit files in "${session.title}" without asking?`;
        const problem = await checkPerson(this.options.askPerson, question);
        if (problem) return problem;
        // Meanwhile this phone may have been paired with another Mac.
        if (this.link?.api !== api) return null;
      }
      const approvalMode = isOn ? "auto_edits" : "ask";
      await api.post(`${path}/mode`, { approvalMode }, isSessionResponse);
      return null;
    });
  }

  /** From the next answer on. The screens show it at once, and go back if the agent refuses. */
  async setModel(sessionId: string, wanted: SetModelRequest): Promise<void> {
    const { link } = this;
    const current = () => this.store.getState().switches[sessionId];
    const show = (next: Switch | null) => {
      const { [sessionId]: _before, ...others } = this.store.getState().switches;
      this.store.setState({ switches: next ? { ...others, [sessionId]: next } : others });
    };
    if (!link || !this.store.getState().app.sessions[sessionId]) return;
    const before = current();
    const isBusy = before?.isSending === true;
    let latest = isBusy ? { ...before.wanted, ...wanted } : wanted;
    show({ isSending: true, wanted: latest });
    // What is being sent already is followed by this.
    if (isBusy) return;
    for (;;) {
      const sent = latest;
      const path = `/v1/sessions/${encodeURIComponent(sessionId)}/model`;
      const result = await link.api.post(path, sent, isSessionResponse).catch(problemOf);
      if (this.link !== link) return;
      latest = current()?.wanted ?? sent;
      if (latest !== sent) continue;
      if (typeof result === "string") return show({ isSending: false, problem: result });
      // The line may bring the same news later. Until then the old model would show again.
      link.sync.setModel(result.session);
      this.store.setState({ app: link.sync.state });
      return show(null);
    }
  }

  /** Deletes a chat for good. Returns whether it is gone. */
  async deleteChat(sessionId: string): Promise<boolean> {
    const { link } = this;
    if (!link || this.store.getState().removals[sessionId]?.isSending) return false;
    const show = (answer: Answer | null) => {
      const { [sessionId]: _before, ...others } = this.store.getState().removals;
      this.store.setState({ removals: answer ? { ...others, [sessionId]: answer } : others });
    };
    show({ isSending: true });
    let problem: string | undefined;
    try {
      await link.api.remove(`/v1/sessions/${encodeURIComponent(sessionId)}`);
    } catch (error) {
      // Somebody else may have deleted it already, or the answer to an earlier try got lost.
      if (!(error instanceof ApiError && error.code === "not_found")) problem = problemOf(error);
    }
    if (this.link !== link) return false;
    if (problem !== undefined) {
      show({ isSending: false, problem });
      return false;
    }
    link.sync.removeSession(sessionId);
    this.drafts.delete(sessionId);
    const outbox = this.store.getState().outbox.filter((each) => each.sessionId !== sessionId);
    this.store.setState({ app: link.sync.state, outbox });
    show(null);
    return true;
  }

  /** One at a time for each chat. `work` returns why it did not happen, or null. */
  private async change(
    sessionId: string,
    work: (link: Link, path: string, session: Session) => Promise<string | null>,
  ): Promise<void> {
    const { link } = this;
    const { app, modes } = this.store.getState();
    const session = app.sessions[sessionId];
    if (!link || !session || modes[sessionId]?.isSending) return;
    const show = (answer: Answer | null) => {
      if (this.link !== link) return;
      const { [sessionId]: _before, ...others } = this.store.getState().modes;
      this.store.setState({ modes: answer ? { ...others, [sessionId]: answer } : others });
    };
    show({ isSending: true });
    try {
      const path = `/v1/sessions/${encodeURIComponent(sessionId)}`;
      const problem = await work(link, path, session);
      show(problem ? { isSending: false, problem } : null);
    } catch (error) {
      show({ isSending: false, problem: problemOf(error) });
    }
  }

  /** One at a time, so that they arrive in the order they were written. */
  private async sendNext(sessionId: string): Promise<void> {
    const { link } = this;
    if (!link || this.sending.has(sessionId)) return;
    this.sending.add(sessionId);
    const isNext = (each: OutMessage) => each.sessionId === sessionId && each.state === "sending";
    for (;;) {
      const message = this.store.getState().outbox.find(isNext);
      if (!message) break;
      const { clientMsgId, text, disposition } = message;
      const path = `/v1/sessions/${encodeURIComponent(sessionId)}/messages`;
      const result = await link.api
        .post(path, { clientMsgId, text, disposition }, isSendMessageResponse)
        .then(afterReply, afterError);
      if (this.link !== link) return;
      const { outbox } = this.store.getState();
      // A stop may have been quicker, and what it said still counts.
      if (!outbox.some((each) => each.clientMsgId === clientMsgId && isNext(each))) continue;
      this.store.setState({ outbox: change(outbox, clientMsgId, result) });
      if (result.state === "waiting") {
        this.holdAll(sessionId);
        break;
      }
    }
    this.sending.delete(sessionId);
  }

  /** The Mac can't be reached, so the rest of the messages has to wait too. */
  private holdAll(sessionId: string): void {
    const outbox = this.store.getState().outbox.map((each): OutMessage => {
      const isHeld = each.sessionId === sessionId && each.state === "sending";
      return isHeld ? { ...each, state: "waiting" } : each;
    });
    this.store.setState({ outbox });
    this.link?.connection.hurry();
    this.callOffResend();
    this.callOffResend = this.schedule(() => this.sendWaiting(), RESEND_MS);
  }

  /** With the same IDs as before, so that what did arrive doesn't count twice. */
  private sendWaiting(): void {
    const { outbox, status } = this.store.getState();
    const waiting = outbox.filter(({ state }) => state === "waiting");
    if (status !== "live" || waiting.length === 0) return;
    this.store.setState({
      outbox: outbox.map((each) =>
        each.state === "waiting" ? { ...each, state: "sending" } : each,
      ),
    });
    for (const { sessionId } of waiting) void this.sendNext(sessionId);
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
