import type { AuditResponse, InboxSnapshot, MeResponse } from "@cockpit/protocol";
import { pageSize } from "./query.ts";
import type { Route } from "./route.ts";

const AUDIT_ENTRIES = 50;
const MAX_AUDIT_ENTRIES = 200;

export const systemRoutes: Route[] = [
  {
    method: "GET",
    path: "/v1/me",
    handle: ({ device, store, name, version }): MeResponse => ({
      device: { id: device.id, name: device.name },
      daemon: { id: store.daemonId, name, version },
    }),
  },
  {
    method: "GET",
    path: "/v1/snapshot",
    handle: ({ hub }): InboxSnapshot => hub.inboxSnapshot(),
  },
  {
    method: "GET",
    path: "/v1/audit",
    handle: ({ store, query }): AuditResponse => ({
      entries: store.listAudit(pageSize(query, AUDIT_ENTRIES, MAX_AUDIT_ENTRIES)),
    }),
  },
];
