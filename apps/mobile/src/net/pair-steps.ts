// What the pairing screen shows, and what it accepts. Spec: PLAN.md M2-03.
import { cockpitAddress, type PairLink, parsePairLink } from "@cockpit/protocol";
import type { PairSecret } from "./pair.ts";

export type PairStep =
  | { name: "scan"; problem?: string }
  | { name: "type" }
  | { name: "confirm"; link: PairLink }
  | { name: "waiting" }
  | { name: "failed"; message: string }
  | { name: "done"; daemonName: string };

/** A link from elsewhere never pairs by itself: the person sees the address first. */
export function firstStep(link?: string): PairStep {
  if (link === undefined) return { name: "scan" };
  const found = parsePairLink(link);
  if (found) return { name: "confirm", link: found };
  return { name: "failed", message: "This link is not a pairing link from Cockpit." };
}

type Params = Record<string, string | string[] | undefined>;

/** Puts a link together again that the router took apart. Undefined if there was none. */
export function linkFromParams(params: Params): string | undefined {
  const parts = ["v", "url", "token"].flatMap((name) => {
    const values = [params[name] ?? []].flat();
    return values.map((value) => `${name}=${encodeURIComponent(value)}`);
  });
  return parts.length > 0 ? `cockpit://pair?${parts.join("&")}` : undefined;
}

/** Null until both fields can be right. */
export function readTyped(
  address: string,
  code: string,
): { url: string; secret: PairSecret } | null {
  const url = cockpitAddress(address);
  const digits = code.replace(/[\s-]/g, "");
  return url && /^\d{6}$/.test(digits) ? { url, secret: { code: digits } } : null;
}
