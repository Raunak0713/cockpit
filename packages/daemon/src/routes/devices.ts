// The phones that are paired. Any of them may remove one, so that a lost phone can be cut off from
// the phone that is left. Spec: PLAN.md M2-03.
import type { DevicesResponse } from "@cockpit/protocol";
import { CockpitError } from "../errors.ts";
import type { Route } from "./route.ts";

export const deviceRoutes: Route[] = [
  {
    method: "GET",
    path: "/v1/devices",
    handle: ({ store }): DevicesResponse => ({ devices: store.listDevices() }),
  },
  {
    method: "DELETE",
    path: "/v1/devices/:id",
    handle: ({ id, device, removeDevice }): void => {
      if (!removeDevice(id, device.id)) {
        throw new CockpitError("not_found", "That phone is not paired.");
      }
    },
  },
];
