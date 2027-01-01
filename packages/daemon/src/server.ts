// The local HTTP API. Every request is checked in the same order: host, origin, size, login, route.
// Spec: PLAN.md 7.3, 7.9 and M1-06.
import { API_ERROR_STATUS, type ApiErrorBody, type HealthResponse } from "@cockpit/protocol";
import type { Server } from "bun";
import { Authenticator, checkAddress, isLoopback, LOOPBACK } from "./auth.ts";
import { checkSize, discardBody, MAX_DISCARD_BYTES, readJson } from "./body.ts";
import { CockpitError } from "./errors.ts";
import { Requests } from "./requests.ts";
import { approvalRoutes } from "./routes/approvals.ts";
import type { Route, Services } from "./routes/route.ts";
import { sessionRoutes } from "./routes/sessions.ts";
import { systemRoutes } from "./routes/system.ts";

/** Starting an agent can take a while. Bun would hang up after 10 seconds. */
const IDLE_SECONDS = 120;

const ROUTES: Route[] = [...systemRoutes, ...sessionRoutes, ...approvalRoutes];

export interface ServerOptions extends Services {
  /** 0 picks a free port. */
  port: number;
  /** The addresses to listen on. */
  hosts: string[];
  /** Must be true to listen on anything but this Mac. */
  allowPlainHttp: boolean;
  /** Other names this Mac is reached by, such as its Tailscale name. */
  names?: string[];
  now?: () => number;
}

export interface RunningServer {
  port: number;
  /** Stops listening, and lets the current requests finish. */
  stop: () => Promise<void>;
}

const HEADERS = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

function reply(error: CockpitError): Response {
  const { code, message, detail } = error;
  const body: ApiErrorBody = { error: { code, message, ...(detail ? { detail } : {}) } };
  const wait = detail?.retryAfter;
  return Response.json(body, {
    status: API_ERROR_STATUS[code],
    headers: { ...HEADERS, ...(wait === undefined ? {} : { "Retry-After": String(wait) }) },
  });
}

const PARAMETER = ":id";

/** Returns what stands in the place of `:id`, or null if the path is another one. */
function match(pattern: string, path: string): string | null {
  const at = pattern.indexOf(PARAMETER);
  if (!pattern.includes(PARAMETER)) return pattern === path ? path : null;
  const end = pattern.slice(at + PARAMETER.length);
  if (!path.startsWith(pattern.slice(0, at)) || !path.endsWith(end)) return null;
  const id = path.slice(at, path.length - end.length);
  return id.includes("/") ? null : id;
}

function createHandler(options: ServerOptions): (request: Request) => Promise<Response> {
  const { port: _port, hosts, allowPlainHttp: _plain, names = [], now, ...services } = options;
  const { log, store, version } = services;
  const auth = new Authenticator(store, now);
  const requests = new Requests(store, now);
  const known = new Set([...LOOPBACK, ...hosts, ...names].map((name) => name.toLowerCase()));

  const answer = async (request: Request): Promise<Response> => {
    checkAddress(request.headers, known);
    checkSize(request.headers);

    const { pathname, searchParams: query } = new URL(request.url);
    if (request.method === "GET" && pathname === "/health") {
      const health: HealthResponse = { ok: services.hub.healthy, version };
      return Response.json(health, { headers: HEADERS });
    }
    const device = auth.check(request.headers.get("authorization"));
    for (const { method, path, handle } of ROUTES) {
      const id = method === request.method ? match(path, pathname) : null;
      if (id === null) continue;
      const body = method === "POST" ? await readJson(request) : undefined;
      const result = await handle({ ...services, requests, device, query, body, id });
      return result === undefined
        ? new Response(null, { status: 204, headers: HEADERS })
        : Response.json(result, { headers: HEADERS });
    }
    throw new CockpitError("not_found", "This is no longer available.");
  };

  return async (request) => {
    try {
      return await answer(request);
    } catch (error) {
      if (error instanceof CockpitError) return reply(error);
      log.error("a request failed", { method: request.method, error });
      return reply(new CockpitError("internal", "Something went wrong on the Mac."));
    } finally {
      // Fails if the phone hung up while sending. Then there is nothing left to read.
      await discardBody(request).catch(() => undefined);
    }
  };
}

export function startServer(options: ServerOptions): RunningServer {
  const open = options.hosts.filter((host) => !isLoopback(host));
  if (open.length > 0 && !options.allowPlainHttp) {
    throw new Error(
      `Refusing to listen on ${open.join(", ")}: others on the network could read everything. Use Tailscale, or set security.allowPlainHttp.`,
    );
  }
  const handle = createHandler(options);
  const servers: Array<Server<undefined>> = [];
  const stop = async (): Promise<void> => {
    await Promise.all(servers.map((server) => server.stop()));
  };
  let { port } = options;
  try {
    for (const hostname of options.hosts) {
      const server = Bun.serve({
        ...{ hostname, port, idleTimeout: IDLE_SECONDS, development: false },
        // Bun turns this on outside development. Then another program could take over our port.
        reusePort: false,
        maxRequestBodySize: MAX_DISCARD_BYTES,
        fetch: handle,
      });
      servers.push(server);
      port = server.port ?? port;
    }
  } catch (error) {
    void stop();
    throw error;
  }
  return { port, stop };
}
