import type { ApprovalResponse } from "@cockpit/protocol";
import { LOCAL_DEVICE_ID } from "../auth.ts";
import { CockpitError } from "../errors.ts";
import type { Route } from "./route.ts";

export const approvalRoutes: Route[] = [
  {
    method: "GET",
    path: "/v1/approvals/:id",
    handle: ({ store, id }): ApprovalResponse => {
      const approval = store.getApproval(id);
      if (!approval) throw new CockpitError("not_found", "This is no longer available.");
      return { approval };
    },
  },
  {
    // Needs no key against repeats: an approval can be answered only once.
    method: "POST",
    path: "/v1/approvals/:id/resolve",
    handle: async (context): Promise<ApprovalResponse> => {
      const { approvals, sessions, store, id, body, device } = context;
      const agent = store.getApproval(id)?.agent;
      // Agents run as the same user, so they can read the token of the command line tool.
      if (device.id === LOCAL_DEVICE_ID && agent && !sessions.isFake(agent)) {
        throw new CockpitError("forbidden", "Only your phone can answer a real agent.");
      }
      return { approval: await approvals.resolve(id, body, device.id) };
    },
  },
];
