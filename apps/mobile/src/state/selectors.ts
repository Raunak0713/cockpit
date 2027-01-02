import type { LiveState } from "./live.ts";

export type InboxState = ReturnType<typeof inboxState>;

/** Leaves out the timelines, so that text that streams in doesn't draw the inbox again. */
export function inboxState({ app, phase, macName, status, hasLoaded, answers }: LiveState) {
  const { sessions, approvals, agents } = app;
  return { phase, macName, status, hasLoaded, answers, sessions, approvals, agents };
}
