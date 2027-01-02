// Who may talk to the daemon. Spec: PLAN.md 7.9, rules 2 to 5.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { newDeviceId } from "@cockpit/protocol";
import { CockpitError } from "./errors.ts";
import type { Device, Store } from "./store.ts";

/** Wrong tokens allowed per minute, for the whole daemon. */
export const MAX_FAILURES = 10;
export const FAILURE_WINDOW_MS = 60_000;
/** `last_seen_at` is written at most this often. */
export const SEEN_EVERY_MS = 60_000;

/** The names of this Mac itself. */
export const LOOPBACK = ["127.0.0.1", "localhost", "::1"];

const hash = (secret: string): string => createHash("sha256").update(secret).digest("hex");
const NOTHING = "";
/** Compared against when there is no such device, so that both cases take the same time. */
const NO_HASH = hash(NOTHING);

export function isLoopback(host: string): boolean {
  return LOOPBACK.includes(host);
}

/** The name in a Host header, without its port. Null if it isn't a plain name or address. */
export function hostName(header: string): string | null {
  const match = /^(?:\[([0-9a-f:]+)\]|([a-z0-9.-]+))(?::\d{1,5})?$/i.exec(header);
  return (match?.[1] ?? match?.[2])?.toLowerCase() ?? null;
}

/** Android's WebSocket adds an Origin that matches the host. Web pages elsewhere can't. */
export function isSameOrigin(origin: string, host: string): boolean {
  if (!/^https?:\/\//i.test(origin)) return false;
  try {
    const from = new URL(origin);
    return from.host === new URL(`${from.protocol}//${host}`).host;
  } catch {
    return false;
  }
}

/** Throws unless the request came to one of our own names, and not from a web page elsewhere. */
export function checkAddress(headers: Headers, known: ReadonlySet<string>): void {
  const host = headers.get("host") ?? NOTHING;
  const name = hostName(host);
  // Otherwise a web page could reach us through a domain name that points to this Mac.
  if (name === null || !known.has(name)) {
    throw new CockpitError("forbidden", "This address is not allowed.");
  }
  const origin = headers.get("origin");
  if (origin !== null && !isSameOrigin(origin, host)) {
    throw new CockpitError("forbidden", "Web pages can't use Cockpit.");
  }
}

/** Makes a device and its token. The token is shown once: only its hash is kept. */
export function addDevice(store: Store, name: string, now: number): { id: string; token: string } {
  const id = newDeviceId();
  const secret = randomBytes(32).toString("base64url");
  store.addDevice({ id, name, createdAt: now }, hash(secret));
  return { id, token: `${id}.${secret}` };
}

/** The command line tool on this Mac. Not a phone, so it is not in the list of devices. */
export const LOCAL_DEVICE_ID = "local";

/** A login that only this run of the daemon knows. Only its hash stays in memory. */
export interface LocalLogin {
  device: Device;
  tokenHash: string;
}

export function makeLocalLogin(now: number): { login: LocalLogin; token: string } {
  const secret = randomBytes(32).toString("base64url");
  const device = { id: LOCAL_DEVICE_ID, name: "This Mac", createdAt: now };
  return { login: { device, tokenHash: hash(secret) }, token: `${LOCAL_DEVICE_ID}.${secret}` };
}

/** The device that has this token, or null if there is none that can still log in. */
export function findDevice(store: Store, token: string, local?: LocalLogin): Device | null {
  const parts = /^([^\s.]+)\.([^\s.]+)$/.exec(token);
  const [, id = NOTHING, secret = NOTHING] = parts ?? [];
  const found =
    local && id === local.device.id ? { ...local, revoked: false } : store.getDevice(id);
  const given = Buffer.from(hash(secret));
  const matches = timingSafeEqual(given, Buffer.from(found?.tokenHash ?? NO_HASH));
  return parts && found && matches && !found.revoked ? found.device : null;
}

export class Authenticator {
  private readonly store: Store;
  private readonly now: () => number;
  /** When the latest wrong tokens came in. */
  private failures: number[] = [];
  private readonly seen = new Map<string, number>();

  private readonly local: LocalLogin | undefined;

  constructor(store: Store, now: () => number = Date.now, local?: LocalLogin) {
    this.local = local;
    this.store = store;
    this.now = now;
  }

  /**
   * Returns the device behind an Authorization header. Throws if there is none. The limit only slows
   * down wrong tokens, so nobody can lock out a phone that is paired.
   */
  check(header: string | null): Device {
    const token = /^Bearer (.+)$/i.exec(header ?? NOTHING)?.[1] ?? NOTHING;
    const device = findDevice(this.store, token, this.local);
    if (device) {
      this.noteSeen(device.id);
      return device;
    }
    if (header !== null) this.countFailure();
    throw new CockpitError("unauthorized", "Pair this phone with your Mac first.");
  }

  private countFailure(): void {
    const now = this.now();
    this.failures = this.failures.filter((at) => at > now - FAILURE_WINDOW_MS);
    const oldest = this.failures[0];
    if (oldest !== undefined && this.failures.length >= MAX_FAILURES) {
      const retryAfter = Math.ceil((oldest + FAILURE_WINDOW_MS - now) / 1_000);
      throw new CockpitError("rate_limited", "Too many wrong attempts.", { retryAfter });
    }
    this.failures.push(now);
  }

  private noteSeen(id: string): void {
    const now = this.now();
    if (now - (this.seen.get(id) ?? Number.NEGATIVE_INFINITY) < SEEN_EVERY_MS) return;
    this.seen.set(id, now);
    this.store.touchDevice(id, now);
  }
}
