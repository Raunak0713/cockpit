import { isSetNotificationsRequest, type NotificationSettings } from "@cockpit/protocol";
import { CockpitError } from "../errors.ts";
import type { Route } from "./route.ts";

const PATH = "/v1/settings/notifications";

export const settingsRoutes: Route[] = [
  {
    method: "GET",
    path: PATH,
    handle: ({ push }): NotificationSettings => push.settings(),
  },
  {
    method: "POST",
    path: PATH,
    handle: ({ push, store, body, device }): NotificationSettings => {
      if (!isSetNotificationsRequest(body)) {
        throw new CockpitError("bad_request", "That is not a valid setting.");
      }
      const { isOn, link } = body;
      if (link !== undefined) push.setLink(link);
      if (isOn !== undefined && isOn !== push.isOn) {
        push.setOn(isOn);
        const action = isOn ? "notifications.on" : "notifications.off";
        store.addAudit({ at: Date.now(), action, deviceId: device.id });
      }
      return push.settings();
    },
  },
  {
    method: "POST",
    path: `${PATH}/test`,
    handle: ({ push }): Promise<void> => push.test(),
  },
];
