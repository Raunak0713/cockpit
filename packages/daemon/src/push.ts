// Sends messages to the person's phone through ntfy, a free app that works beside Expo Go. Whoever
// knows the topic can read along, so it is treated like a password. Spec: PLAN.md M5-03.
import { randomBytes } from "node:crypto";
import type { NotificationSettings } from "@cockpit/protocol";
import { CockpitError } from "./errors.ts";
import type { PushMessage } from "./notify.ts";
import type { Store } from "./store.ts";

/** Shorter than the phone waits for us, so that it can still say what went wrong. */
export const SEND_MS = 8_000;

const TOPIC_KEY = "push_topic";
const ON_KEY = "push_on";
const LINK_KEY = "push_link";
/** Opens the app once it has its own build. In Expo Go the app says what its address is. */
const OWN_LINK = "cockpit://";

/** ntfy's numbers: 4 also shows while a Focus is on, if the person allows that. */
const PRIORITY = { urgent: 4, usual: 3 };

export class PushError extends Error {}

export interface PushOptions {
  store: Store;
  /** For example `https://ntfy.sh`. */
  server: string;
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
}

export class Push {
  private readonly store: Store;
  private readonly server: string;
  private readonly fetch: NonNullable<PushOptions["fetch"]>;

  constructor({ store, server, fetch: send = fetch }: PushOptions) {
    this.store = store;
    this.server = server;
    this.fetch = send;
  }

  /** Off until the person turns it on, because the messages go through somebody else's server. */
  get isOn(): boolean {
    return this.store.getKv(ON_KEY) === "1";
  }

  settings(): NotificationSettings {
    return { isOn: this.isOn, server: this.server, topic: this.topic() };
  }

  setOn(isOn: boolean): void {
    this.store.setKv(ON_KEY, isOn ? "1" : "0");
  }

  /** What a tap opens. The app's page is added to the end. */
  setLink(link: string): void {
    this.store.setKv(LINK_KEY, link);
  }

  /** Throws a `PushError` if ntfy did not take it. Its message never holds the topic. */
  async send({ text, isUrgent, path }: PushMessage): Promise<void> {
    const body = JSON.stringify({
      ...{ topic: this.topic(), title: "Cockpit", message: text },
      priority: isUrgent ? PRIORITY.urgent : PRIORITY.usual,
      click: `${this.store.getKv(LINK_KEY) ?? OWN_LINK}${path}`,
    });
    let response: Response;
    try {
      const signal = AbortSignal.timeout(SEND_MS);
      response = await this.fetch(`${this.server}/`, { method: "POST", body, signal });
    } catch {
      throw new PushError("Your Mac can't reach ntfy.");
    }
    if (response.status === 429) throw new PushError("ntfy says that it got too many messages.");
    if (!response.ok) throw new PushError(`ntfy refused the message (${response.status}).`);
  }

  /** Sent even while notifications are off, so that it can be tried first. */
  async test(): Promise<void> {
    try {
      await this.send({ text: "Notifications work", isUrgent: true, path: "" });
    } catch (error) {
      if (!(error instanceof PushError)) throw error;
      throw new CockpitError("internal", error.message);
    }
  }

  private topic(): string {
    const known = this.store.getKv(TOPIC_KEY);
    if (known !== null) return known;
    const topic = `cockpit-${randomBytes(20).toString("hex")}`;
    this.store.setKv(TOPIC_KEY, topic);
    return topic;
  }
}
