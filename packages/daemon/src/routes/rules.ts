import type { RulesResponse } from "@cockpit/protocol";
import { CockpitError } from "../errors.ts";
import { redactForLog } from "../util/redact.ts";
import type { Route } from "./route.ts";

/** A rule is made by answering "always" to a question, and in no other way. */
export const ruleRoutes: Route[] = [
  {
    method: "GET",
    path: "/v1/rules",
    handle: ({ store }): RulesResponse => ({ rules: store.listRules() }),
  },
  {
    method: "DELETE",
    path: "/v1/rules/:id",
    handle: ({ store, id, device }): void => {
      const rule = store.listRules().find((each) => each.id === id);
      if (!rule || !store.removeRule(id)) {
        throw new CockpitError("not_found", "This is not allowed any more.");
      }
      const detail = redactForLog(rule.command, 500);
      store.addAudit({ at: Date.now(), action: "rule.remove", deviceId: device.id, detail });
    },
  },
];
