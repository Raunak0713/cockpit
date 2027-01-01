import type { ApprovalResponse } from "@cockpit/protocol";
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
    handle: async ({ approvals, id, body, device }): Promise<ApprovalResponse> => ({
      approval: await approvals.resolve(id, body, device.id),
    }),
  },
];
