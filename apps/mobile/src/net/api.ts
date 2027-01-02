// Requests to the Mac. Spec: PLAN.md 7.3 and M2-04.
import { type ApiErrorCode, isApiErrorBody } from "@cockpit/protocol";
import { type Schedule, withTimer } from "../util/schedule.ts";
import type { Login } from "./login.ts";

export const REQUEST_MS = 10_000;

/** Its message is for the person. */
export class ApiError extends Error {
  readonly code: ApiErrorCode | "unreachable";

  constructor(code: ApiErrorCode | "unreachable", message: string) {
    super(message);
    this.name = "ApiError";
    this.code = code;
  }
}

export interface ApiOptions {
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  schedule?: Schedule;
}

export type Api = ReturnType<typeof createApi>;

export function createApi(
  { url, token }: Pick<Login, "url" | "token">,
  { fetch: send = fetch, schedule = withTimer }: ApiOptions = {},
) {
  const once = async (method: string, path: string, body?: unknown): Promise<unknown> => {
    const end = new AbortController();
    const callOff = schedule(() => end.abort(), REQUEST_MS);
    let reply: unknown;
    let ok: boolean;
    try {
      const response = await send(`${url}${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        signal: end.signal,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const text = await response.text();
      reply = text === "" ? undefined : JSON.parse(text);
      ok = response.ok;
    } catch {
      // Also for an answer that isn't JSON: then something else lives at this address.
      throw new ApiError("unreachable", "Can't reach your Mac.");
    } finally {
      callOff();
    }
    if (isApiErrorBody(reply)) throw new ApiError(reply.error.code, reply.error.message);
    if (!ok) throw new ApiError("internal", "Something went wrong on the Mac.");
    return reply;
  };

  const request = async <T>(
    isExpected: (reply: unknown) => reply is T,
    ...call: Parameters<typeof once>
  ): Promise<T> => {
    const reply = await once(...call).catch((error: unknown) => {
      if (error instanceof ApiError && error.code === "unreachable") return once(...call);
      throw error;
    });
    if (!isExpected(reply)) throw new ApiError("internal", "Your Mac sent something unexpected.");
    return reply;
  };

  return {
    get: <T>(path: string, isExpected: (reply: unknown) => reply is T) =>
      request(isExpected, "GET", path),
    /** Tries twice, so only for requests that the daemon recognises when they come again. */
    post: <T>(path: string, body: unknown, isExpected: (reply: unknown) => reply is T) =>
      request(isExpected, "POST", path, body),
    /** Returns nothing. One that is already gone is an error. */
    remove: async (path: string): Promise<void> => void (await once("DELETE", path)),
    /** Whether the Mac still knows this phone. True too if it can't be asked. */
    isPaired: async (): Promise<boolean> => {
      try {
        await once("GET", "/v1/me");
      } catch (error) {
        return !(error instanceof ApiError && error.code === "unauthorized");
      }
      return true;
    },
  };
}
