import type { ApprovalManager } from "../approvals.ts";
import type { Hub } from "../hub.ts";
import type { Pairings } from "../pairing.ts";
import type { Push } from "../push.ts";
import type { Requests } from "../requests.ts";
import type { SessionManager } from "../sessions.ts";
import type { Device, Store } from "../store.ts";
import type { Logger } from "../util/log.ts";

/** What the routes work with. */
export interface Services {
  hub: Hub;
  store: Store;
  sessions: SessionManager;
  approvals: ApprovalManager;
  push: Push;
  log: Logger;
  /** What the phone shows for this Mac. */
  name: string;
  version: string;
}

export interface RouteContext extends Services {
  requests: Requests;
  pairings: Pairings;
  device: Device;
  /** `by` is the device that asks for it. Returns false if there is no such phone. */
  removeDevice: (id: string, by: string) => boolean;
  query: URLSearchParams;
  /** The part of the path that `:id` stands for. */
  id: string;
  /** The parsed body. Check it with a guard: it can be anything. */
  body: unknown;
}

export interface Route {
  method: "GET" | "POST" | "DELETE";
  /** With `:id` for the part that changes. */
  path: string;
  /** Returns the JSON to send, or nothing for an empty reply. */
  handle: (context: RouteContext) => unknown;
}
