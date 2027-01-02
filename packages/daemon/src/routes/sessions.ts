import {
  type AgentKind,
  type ItemsPage,
  isCreateSessionInput,
  isRecord,
  isSendMessageInput,
  isSetModelRequest,
  isSetModeRequest,
  type SendMessageResponse,
  type Session,
  type SessionResponse,
  type StopResponse,
} from "@cockpit/protocol";
import { LOCAL_DEVICE_ID } from "../auth.ts";
import { CockpitError } from "../errors.ts";
import { type Hub, PAGE_ITEMS } from "../hub.ts";
import { pageSize, wholeNumber } from "./query.ts";
import type { Route, RouteContext } from "./route.ts";

const MAX_PAGE_ITEMS = 200;

/**
 * Agents run as the same user, so they can read the token of the command line tool. They must not get
 * to decide that nobody has to be asked.
 */
function checkMayRelax({ sessions, device }: RouteContext, agent: AgentKind): void {
  if (device.id === LOCAL_DEVICE_ID && !sessions.isFake(agent)) {
    throw new CockpitError("forbidden", "Only your phone can turn this on.");
  }
}

function find(hub: Hub, id: string): Session {
  const session = hub.getSession(id);
  if (!session) throw new CockpitError("not_found", "This session is no longer available.");
  return session;
}

export const sessionRoutes: Route[] = [
  {
    method: "GET",
    path: "/v1/sessions/:id",
    handle: ({ hub, id }): SessionResponse => ({ session: find(hub, id) }),
  },
  {
    method: "GET",
    path: "/v1/sessions/:id/items",
    handle: ({ hub, id, query }): ItemsPage => {
      find(hub, id);
      const limit = pageSize(query, PAGE_ITEMS, MAX_PAGE_ITEMS);
      return hub.itemsPage(id, wholeNumber(query, "before"), limit);
    },
  },
  {
    method: "POST",
    path: "/v1/sessions",
    handle: async (context): Promise<SessionResponse> => {
      const { hub, sessions, requests, body } = context;
      if (!isCreateSessionInput(body)) {
        throw new CockpitError("bad_request", "That is not a valid session.");
      }
      if (body.approvalMode === "auto_edits") checkMayRelax(context, body.agent);
      const { clientReqId } = body;
      if (!clientReqId) return { session: await sessions.create(body) };
      // Only the ID is kept, so that a repeat gets the session as it is now.
      const result = await requests.once(
        `session:${clientReqId}`,
        async () => (await sessions.create(body)).id,
      );
      if (!result.known) {
        throw new CockpitError("conflict", "This may have started already. Check your sessions.");
      }
      return { session: find(hub, result.value) };
    },
  },
  {
    method: "POST",
    path: "/v1/sessions/:id/messages",
    handle: async (context): Promise<SendMessageResponse> => {
      const { hub, sessions, requests, log, id, body } = context;
      const message = isRecord(body) ? { ...body, sessionId: id } : null;
      if (!isSendMessageInput(message) || message.text.trim() === "") {
        throw new CockpitError("bad_request", "That is not a valid message.");
      }
      find(hub, id);
      const work = async (): Promise<SendMessageResponse> => {
        try {
          await sessions.send(id, message);
          return { status: "sent" };
        } catch (error) {
          if (error instanceof CockpitError) throw error;
          log.error("could not tell if a message was sent", { sessionId: id, error });
          return { status: "maybe_sent" };
        }
      };
      const result = await requests.once(`message:${id}:${message.clientMsgId}`, work);
      return result.known ? result.value : { status: "maybe_sent" };
    },
  },
  {
    method: "POST",
    path: "/v1/sessions/:id/mode",
    handle: (context): SessionResponse => {
      const { hub, sessions, store, device, id, body } = context;
      if (!isSetModeRequest(body)) throw new CockpitError("bad_request", "There is no such mode.");
      const { approvalMode } = body;
      if (approvalMode === "auto_edits") checkMayRelax(context, find(hub, id).agent);
      const session = sessions.setMode(id, approvalMode);
      const action = `mode.${approvalMode}`;
      store.addAudit({ at: Date.now(), action, sessionId: id, deviceId: device.id });
      return { session };
    },
  },
  {
    method: "POST",
    path: "/v1/sessions/:id/model",
    handle: async ({ sessions, id, body }): Promise<SessionResponse> => {
      if (!isSetModelRequest(body)) {
        throw new CockpitError("bad_request", "Say which model or level to use.");
      }
      return { session: await sessions.setModel(id, body) };
    },
  },
  {
    method: "POST",
    path: "/v1/sessions/:id/stop",
    handle: ({ sessions, id }): Promise<StopResponse> => sessions.stop(id),
  },
  {
    method: "DELETE",
    path: "/v1/sessions/:id",
    handle: async ({ sessions, store, id, device }): Promise<void> => {
      await sessions.delete(id);
      // Without its title, because that was part of the chat.
      const action = "session.delete";
      store.addAudit({ at: Date.now(), action, sessionId: id, deviceId: device.id });
    },
  },
  {
    method: "POST",
    path: "/v1/sessions/:id/read",
    handle: ({ hub, id }): void => {
      find(hub, id);
      hub.markRead(id);
    },
  },
];
