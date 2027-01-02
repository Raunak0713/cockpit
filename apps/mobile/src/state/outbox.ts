// Messages that were written here and that the Mac hasn't shown yet. Spec: PLAN.md M2-07.
import type { SendMessageResponse, TimelineItem } from "@cockpit/protocol";
import { ApiError } from "../net/api.ts";

/**
 * `waiting`: the Mac can't be reached, so it is sent once it can be.
 * `sent`: the agent has it, but hasn't started on it.
 * `unsure`: it may have arrived, so only the person can decide to send it once more.
 */
export type OutState = "sending" | "waiting" | "sent" | "failed" | "unsure";

export interface OutMessage {
  /** The Mac acts on each ID once, however often it comes. */
  clientMsgId: string;
  sessionId: string;
  text: string;
  disposition: "auto" | "steer" | "follow_up";
  state: OutState;
  /** For the person. */
  problem?: string;
}

export function change(
  outbox: OutMessage[],
  clientMsgId: string,
  to: Pick<OutMessage, "state" | "problem">,
): OutMessage[] {
  return outbox.map((message) => {
    if (message.clientMsgId !== clientMsgId) return message;
    const { problem: _old, ...rest } = message;
    return { ...rest, ...to };
  });
}

export function remove(outbox: OutMessage[], clientMsgId: string): OutMessage[] {
  return outbox.filter((message) => message.clientMsgId !== clientMsgId);
}

/** Leaves out what the timelines show by now. Returns the same list if that is nothing. */
export function withoutShown(
  outbox: OutMessage[],
  itemsBySession: Record<string, TimelineItem[]>,
): OutMessage[] {
  const isShown = ({ sessionId, clientMsgId }: OutMessage) =>
    itemsBySession[sessionId]?.some((item) => item.clientMsgId === clientMsgId) === true;
  return outbox.some(isShown) ? outbox.filter((message) => !isShown(message)) : outbox;
}

/** After a stop: the agent threw these away before it read them. */
export function withCleared(
  outbox: OutMessage[],
  sessionId: string,
  clearedQueue: string[],
): OutMessage[] {
  const cleared = [...clearedQueue];
  return outbox.map((message) => {
    const at = cleared.indexOf(message.text);
    const isThere = message.state === "sent" || message.state === "sending";
    if (message.sessionId !== sessionId || !isThere || at === -1) return message;
    cleared.splice(at, 1);
    return { ...message, state: "failed", problem: "The run was stopped before this was read." };
  });
}

export function afterReply({ status }: SendMessageResponse): Pick<OutMessage, "state" | "problem"> {
  if (status === "sent") return { state: "sent" };
  return { state: "unsure", problem: "This may have arrived. Look before you send it again." };
}

export function afterError(error: unknown): Pick<OutMessage, "state" | "problem"> {
  if (!(error instanceof ApiError)) return { state: "unsure", problem: "Something went wrong." };
  if (error.code === "unreachable") return { state: "waiting" };
  // The Mac broke while it worked on this, so nobody can tell.
  if (error.code === "internal") return { state: "unsure", problem: error.message };
  return { state: "failed", problem: error.message };
}
