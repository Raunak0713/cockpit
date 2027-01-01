import type { InboxSnapshot, MeResponse } from "@cockpit/protocol";
import type { Route } from "./route.ts";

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
];
