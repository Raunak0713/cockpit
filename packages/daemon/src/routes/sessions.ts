import {
  type ItemsPage,
  isCreateSessionInput,
  isRecord,
  isSendMessageInput,
  type SendMessageResponse,
  type Session,
  type SessionResponse,
  type StopResponse,
} from "@cockpit/protocol";
import { CockpitError } from "../errors.ts";
import { type Hub, PAGE_ITEMS } from "../hub.ts";
import type { Route } from "./route.ts";

const MAX_PAGE_ITEMS = 200;

function find(hub: Hub, id: string): Session {
  const session = hub.getSession(id);
  if (!session) throw new CockpitError("not_found", "This session is no longer available.");
  return session;
}

/** A whole number from the query, or null if it isn't there. */
function wholeNumber(query: URLSearchParams, name: string): number | null {
  const text = query.get(name);
  if (text === null) return null;
  const value = Number(text);
  if (!/^\d+$/.test(text) || !Number.isSafeInteger(value)) {
    throw new CockpitError("bad_request", `"${name}" must be a whole number.`);
  }
  return value;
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
      const limit = wholeNumber(query, "limit") ?? PAGE_ITEMS;
      if (limit < 1 || limit > MAX_PAGE_ITEMS) {
        throw new CockpitError("bad_request", `"limit" must be from 1 to ${MAX_PAGE_ITEMS}.`);
      }
      return hub.itemsPage(id, wholeNumber(query, "before"), limit);
    },
  },
  {
    method: "POST",
    path: "/v1/sessions",
    handle: async ({ hub, sessions, requests, body }): Promise<SessionResponse> => {
      if (!isCreateSessionInput(body)) {
        throw new CockpitError("bad_request", "That is not a valid session.");
      }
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
    path: "/v1/sessions/:id/stop",
    handle: ({ sessions, id }): Promise<StopResponse> => sessions.stop(id),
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
