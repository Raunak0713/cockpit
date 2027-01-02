// Swaps a pairing secret for a login. Spec: PLAN.md M2-03.
import {
  isApiErrorBody,
  isPairExchangeResponse,
  MAX_DEVICE_NAME_CHARS,
  type PairExchangeRequest,
} from "@cockpit/protocol";
import type { Login } from "./login.ts";

/** Less than the 120 seconds after which the Mac hangs up. */
export const ANSWER_MS = 100_000;

export type PairSecret = { token: string } | { code: string };

/** Its message is for the person. */
export class PairError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PairError";
  }
}

const UNREACHABLE =
  "Can't reach your Mac. Check that it is awake, and that Tailscale is on, on both.";
const NO_ANSWER = "Nobody answered on your Mac. Try again, and say yes there.";

export interface PairOptions {
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  /** What this phone has saved. Its old entry on the same Mac goes away. */
  old?: Login | null;
  /** The person went back. */
  signal?: AbortSignal;
  answerMs?: number;
}

/** Waits until the person says yes on the Mac. Throws a `PairError` if that doesn't happen. */
export async function pairWith(
  url: string,
  secret: PairSecret,
  deviceName: string,
  { fetch: send = fetch, old, signal, answerMs = ANSWER_MS }: PairOptions = {},
): Promise<Login> {
  const name = deviceName.trim().slice(0, MAX_DEVICE_NAME_CHARS) || "Phone";
  // A login is a secret of one Mac, so no other may see it.
  const again = old?.url === url ? { oldToken: old.token } : {};
  const request: PairExchangeRequest = { ...secret, deviceName: name, ...again };
  const end = new AbortController();
  const stop = () => end.abort();
  let late = false;
  const timer = setTimeout(() => {
    late = true;
    stop();
  }, answerMs);
  signal?.addEventListener("abort", stop);
  if (signal?.aborted) stop();
  let body: unknown;
  try {
    const response = await send(`${url}/v1/pair/exchange`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
      signal: end.signal,
    });
    body = await response.json();
  } catch {
    // Also for an answer that isn't JSON: then something else lives at this address.
    throw new PairError(late ? NO_ANSWER : UNREACHABLE);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
  if (isApiErrorBody(body)) throw new PairError(body.error.message);
  if (!isPairExchangeResponse(body)) throw new PairError("That address is not Cockpit.");
  const { deviceToken, device, daemon } = body;
  return {
    ...{ url, token: deviceToken, deviceId: device.id },
    ...{ daemonId: daemon.id, daemonName: daemon.name },
  };
}
