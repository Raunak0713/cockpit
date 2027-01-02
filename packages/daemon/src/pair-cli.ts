// `cockpitd pair`: shows a code, and asks before it lets a phone in. Spec: PLAN.md M2-03.
import { pairLink } from "@cockpit/protocol";
import { renderUnicodeCompact } from "uqr";
import type { NewPairing, PairingState } from "./pairing.ts";

const CHECK_MS = 300;
/** White on black, whatever the colours of the terminal are. Else some cameras can't read it. */
const QR_COLORS = "\u001b[97;40m";
const PLAIN = "\u001b[0m";

/** Ends the command with a sentence for the person. */
export class PairError extends Error {}

export interface PairIo {
  call: <T>(method: "GET" | "POST", path: string, body?: unknown) => Promise<T>;
  out: (line: string) => void;
  /** Shows a question, and resolves with the line that the person typed. */
  ask: (question: string) => Promise<string>;
  /** Makes text from a phone safe to print. */
  visible: (text: string) => string;
  checkMs?: number;
}

function qrLines(text: string): string[] {
  const lines = renderUnicodeCompact(text, { border: 2 }).split("\n");
  return lines.map((line) => `${QR_COLORS}${line}${PLAIN}`);
}

/** `url` is how the phone reaches this Mac. */
export async function pairPhone(url: string, io: PairIo): Promise<number> {
  const { call, out, ask, visible, checkMs = CHECK_MS } = io;
  const { id, token, code } = await call<NewPairing>("POST", "/v1/pairings");
  out("Scan this with Cockpit on your phone:");
  out("");
  qrLines(pairLink({ url, token })).forEach(out);
  out("");
  out("Or type this by hand:");
  out(`  Address  ${url.replace("https://", "")}`);
  out(`  Code     ${code.slice(0, 3)} ${code.slice(3)}`);
  out("");
  out("Waiting for your phone. Press Ctrl+C to end.");

  /** Questions that were answered too late, so that none is asked twice. */
  const asked = new Set<string>();
  for (;;) {
    const state = await call<PairingState>("GET", `/v1/pairings/${id}`);
    if (state.status === "expired") throw new PairError("The code has expired. Run this again.");
    if (state.status !== "open" && state.status !== "asking") {
      throw new PairError("Too many wrong codes, or pairing was ended. Run this again.");
    }
    if (!state.ask || asked.has(state.ask.id)) {
      await Bun.sleep(checkMs);
      continue;
    }
    const name = visible(state.ask.deviceName);
    asked.add(state.ask.id);
    const yes = /^y(es)?$/i.test((await ask(`Pair "${name}"? [y/N] `)).trim());
    try {
      await call("POST", `/v1/pairings/${state.ask.id}/answer`, { yes });
    } catch (error) {
      // The phone hung up, or the time was over. The next look at the state tells which.
      out(error instanceof Error ? error.message : String(error));
      continue;
    }
    out(yes ? `Paired "${name}".` : `"${name}" was not paired.`);
    return yes ? 0 : 1;
  }
}
