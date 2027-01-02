// What the QR code holds. The Mac writes it, and the phone reads it. Spec: PLAN.md M2-03.
const VERSION = "1";
const HOST = /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::\d{1,5})?$/;
const TOKEN = /^[\w-]{20,200}$/;

export interface PairLink {
  /** Such as `https://my-mac.example.ts.net`, without a path. */
  url: string;
  token: string;
}

/**
 * Turns what a person typed into an address, or null if it can't be one. Always https: anything else
 * would send the phone's login where others can read it.
 */
export function cockpitAddress(text: string): string | null {
  const host = text
    .trim()
    .toLowerCase()
    .replace(/^https:\/\//, "")
    .replace(/\/$/, "");
  return HOST.test(host) ? `https://${host}` : null;
}

export function pairLink({ url, token }: PairLink): string {
  return `cockpit://pair?v=${VERSION}&url=${encodeURIComponent(url)}&token=${token}`;
}

/** Null for any other QR code or link. Anyone can make one, so nothing in it is trusted. */
export function parsePairLink(text: string): PairLink | null {
  const query = /^cockpit:\/\/pair\/?\?(.*)$/.exec(text.trim())?.[1];
  if (query === undefined) return null;
  // By hand, because React Native's own URL class is not complete.
  const values = new Map<string, string>();
  for (const part of query.split("&")) {
    const at = part.indexOf("=");
    const name = part.slice(0, Math.max(at, 0));
    if (values.has(name)) return null;
    try {
      values.set(name, decodeURIComponent(part.slice(at + 1)));
    } catch {
      return null;
    }
  }
  const token = values.get("token");
  const given = values.get("url");
  if (
    !token ||
    !given ||
    values.get("v") !== VERSION ||
    !given.startsWith("https://") ||
    !TOKEN.test(token)
  )
    return null;
  const url = cockpitAddress(given);
  return url ? { url, token } : null;
}
