// Events as adapters and the daemon create them, before the hub numbers them.
import type { DaemonEvent, TimelineItem } from "@cockpit/protocol";

type WithoutSeq<E> = E extends { type: "heartbeat" }
  ? never
  : E extends { item: TimelineItem }
    ? Omit<E, "seq" | "item"> & { item: Omit<TimelineItem, "seq"> }
    : Omit<E, "seq">;

/** An event before the hub has numbered it. */
export type NewEvent = WithoutSeq<DaemonEvent>;

export type TextEvent = Extract<NewEvent, { type: "item_delta" }>;
