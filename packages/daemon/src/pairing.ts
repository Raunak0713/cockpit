// Lets a new phone in, once, after a person at the Mac says yes. Spec: PLAN.md M2-03.
// Kept in memory only: a pairing needs its terminal, and that ends with the daemon too.
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { randomId } from "@cockpit/protocol";
import { addDevice, findDevice } from "./auth.ts";
import { CockpitError } from "./errors.ts";
import { type Schedule, withTimer } from "./hub.ts";
import type { Store } from "./store.ts";

/** Six digits are only safe with a limit as low as this. */
export const MAX_WRONG = 5;

/** `asking`: a phone had the right secret, and the person has to say yes or no. */
export type PairingStatus = "open" | "asking" | "paired" | "cancelled" | "expired";

/** What the terminal shows once. Only hashes are kept. */
export interface NewPairing {
  id: string;
  /** For the QR code. */
  token: string;
  /** For typing by hand. */
  code: string;
  expiresAt: number;
}

export interface PairingState {
  status: PairingStatus;
  /** Who is asking. An answer names this ID, so it can't reach a phone that came later. */
  ask?: { id: string; deviceName: string };
}

export interface PairedDevice {
  id: string;
  name: string;
  /** What the phone logs in with from now on. */
  token: string;
}

export type PairingSecret = { token: string } | { code: string };

/** What a phone says about itself. */
export interface PairingPhone {
  deviceName: string;
  /** Its login from before. Proves that it is the same phone, which a name can't. */
  oldToken?: string;
}

interface Ask extends PairingPhone {
  id: string;
  end: (result: PairedDevice | CockpitError) => void;
}

interface Pairing {
  id: string;
  tokenHash: Buffer;
  codeHash: Buffer;
  status: PairingStatus;
  wrong: number;
  ask: Ask | null;
  cancelTimer: () => void;
}

export interface PairingsOptions {
  store: Store;
  ttlSeconds: number;
  /** Removes the old entry of a phone that pairs again. `by` is its new one. */
  removeDevice: (id: string, by: string) => void;
  now?: () => number;
  schedule?: Schedule;
}

const hash = (secret: string): Buffer => createHash("sha256").update(secret).digest();

// The same words for every reason, so that guessing teaches nothing.
const wrongSecret = () => new CockpitError("forbidden", "That code is wrong, or it has expired.");
const notAsked = () => new CockpitError("conflict", "That phone is no longer waiting.");

export class Pairings {
  private readonly store: Store;
  private readonly ttlMs: number;
  private readonly removeDevice: PairingsOptions["removeDevice"];
  private readonly now: () => number;
  private readonly schedule: Schedule;
  /** The latest one. Stays after its end, so that the terminal can see how it ended. */
  private current: Pairing | null = null;

  constructor(options: PairingsOptions) {
    const { store, ttlSeconds, removeDevice, now = Date.now, schedule = withTimer } = options;
    this.store = store;
    this.removeDevice = removeDevice;
    this.ttlMs = ttlSeconds * 1_000;
    this.now = now;
    this.schedule = schedule;
  }

  /** Ends the one before it, so that only one code works at a time. */
  create(): NewPairing {
    this.cancel();
    const id = randomId();
    const token = randomBytes(32).toString("base64url");
    const code = String(randomInt(1_000_000)).padStart(6, "0");
    const pairing: Pairing = {
      ...{ id, tokenHash: hash(token), codeHash: hash(code) },
      ...{ status: "open", wrong: 0, ask: null },
      cancelTimer: this.schedule(() => this.end(pairing, "expired", wrongSecret()), this.ttlMs),
    };
    this.current = pairing;
    return { id, token, code, expiresAt: this.now() + this.ttlMs };
  }

  /** Null if there is no such pairing, or a newer one took its place. */
  state(id: string): PairingState | null {
    if (this.current?.id !== id) return null;
    const { status, ask } = this.current;
    return ask ? { status, ask: { id: ask.id, deviceName: ask.deviceName } } : { status };
  }

  /** Waits for the person at the Mac. `signal` tells that the phone hung up. */
  async exchange(
    secret: PairingSecret,
    phone: PairingPhone,
    signal?: AbortSignal,
  ): Promise<PairedDevice> {
    const pairing = this.current;
    if (!pairing || !["open", "asking"].includes(pairing.status)) throw wrongSecret();
    if (!this.matches(pairing, secret)) {
      pairing.wrong += 1;
      if (pairing.wrong >= MAX_WRONG) this.end(pairing, "cancelled", wrongSecret());
      throw wrongSecret();
    }
    if (pairing.ask) throw new CockpitError("conflict", "Another phone is being paired.");
    if (signal?.aborted) throw notAsked();
    const result = await new Promise<PairedDevice | CockpitError>((resolve) => {
      const deviceName = phone.deviceName.trim();
      const ask: Ask = { ...phone, id: randomId(), deviceName, end: resolve };
      pairing.ask = ask;
      pairing.status = "asking";
      const hungUp = () => {
        if (pairing.ask !== ask) return;
        // The same code may be tried again.
        pairing.ask = null;
        pairing.status = "open";
        resolve(notAsked());
      };
      signal?.addEventListener("abort", hungUp, { once: true });
    });
    if (result instanceof CockpitError) throw result;
    return result;
  }

  /** The answer of the person at the Mac. */
  answer(askId: string, yes: boolean): void {
    const pairing = this.current;
    if (!pairing?.ask || pairing.ask.id !== askId) throw notAsked();
    if (!yes) {
      this.end(pairing, "cancelled", new CockpitError("forbidden", "Your Mac said no."));
      return;
    }
    const at = this.now();
    const { deviceName: name, oldToken } = pairing.ask;
    const { id, token } = this.store.transaction(() => {
      const device = addDevice(this.store, name, at);
      this.store.addAudit({ at, action: "device.paired", deviceId: device.id, detail: name });
      const old = oldToken ? findDevice(this.store, oldToken) : null;
      if (old) this.removeDevice(old.id, device.id);
      return device;
    });
    this.end(pairing, "paired", { id, name, token });
  }

  /** Ends the current pairing, if it still goes on. */
  cancel(): void {
    const pairing = this.current;
    if (pairing) this.end(pairing, "cancelled", wrongSecret());
  }

  private matches(pairing: Pairing, secret: PairingSecret): boolean {
    return "token" in secret
      ? timingSafeEqual(hash(secret.token), pairing.tokenHash)
      : timingSafeEqual(hash(secret.code.replace(/[\s-]/g, "")), pairing.codeHash);
  }

  /** Does nothing if it has ended before. */
  private end(pairing: Pairing, status: PairingStatus, result: PairedDevice | CockpitError): void {
    if (!["open", "asking"].includes(pairing.status)) return;
    pairing.cancelTimer();
    const { ask } = pairing;
    pairing.ask = null;
    pairing.status = status;
    ask?.end(result);
  }
}
