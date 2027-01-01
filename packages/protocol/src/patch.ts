import type { Session, SessionPatch } from "./types.ts";

/** `null` removes a field. `isSessionPatch` only lets `null` through for optional fields. */
export function applySessionPatch(session: Session, patch: SessionPatch): Session {
  const merged = { ...session, ...patch, id: session.id };
  return Object.fromEntries(
    Object.entries(merged).filter(([, value]) => value !== null),
  ) as unknown as Session;
}
