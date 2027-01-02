// The local HTTP API. Every request is checked in the same order: host, origin, size, login, route.
// Spec: PLAN.md 7.3, 7.9 and M1-06.
import { API_ERROR_STATUS, type ApiErrorBody, type HealthResponse } from "@cockpit/protocol";
import type { Server } from "bun";
import {
  Authenticator,
  checkAddress,
  isLoopback,
  LOCAL_DEVICE_ID,
  LOOPBACK,
  type LocalLogin,
} from "./auth.ts";
import { checkSize, discardBody, MAX_DISCARD_BYTES, readJson } from "./body.ts";
import { CockpitError } from "./errors.ts";
import { Pairings } from "./pairing.ts";
import { Requests } from "./requests.ts";
import { approvalRoutes } from "./routes/approvals.ts";
import { choiceRoutes } from "./routes/choices.ts";
import { deviceRoutes } from "./routes/devices.ts";
import { EXCHANGE_PATH, exchange, pairRoutes } from "./routes/pair.ts";
import type { Route, Services } from "./routes/route.ts";
import { ruleRoutes } from "./routes/rules.ts";
import { sessionRoutes } from "./routes/sessions.ts";
import { settingsRoutes } from "./routes/settings.ts";
import { systemRoutes } from "./routes/system.ts";
import { type Connection, SOCKET_PATH, Sockets } from "./ws.ts";

/** Starting an agent can take a while. Bun would hang up after 10 seconds. */
export const IDLE_SECONDS = 120;
/** How long `stop` waits for the current requests. */
export const STOP_MS = 2_000;
const STOP_CHECK_MS = 10;

const ROUTES: Route[] = [
  ...[...systemRoutes, ...sessionRoutes, ...choiceRoutes, ...ruleRoutes, ...approvalRoutes],
  ...[...pairRoutes, ...deviceRoutes, ...settingsRoutes],
];

export interface ServerOptions extends Services {
  /** 0 picks a free port. */
  port: number;
  /** The addresses to listen on. */
  hosts: string[];
  /** Must be true to listen on anything but this Mac. */
  allowPlainHttp: boolean;
  /** Other names this Mac is reached by, such as its Tailscale name. */
  names?: string[];
  /** Lets the command line tool in. */
  localLogin?: LocalLogin;
  /** How long a pairing code works. */
  pairingSeconds?: number;
  now?: () => number;
}

/** `by` is the device that asks for it, and is this Mac if left out. */
type RemoveDevice = (id: string, by?: string) => boolean;

export interface RunningServer {
  port: number;
  /** Its token stops working, and its connections close at once. Returns false if it was not there. */
  removeDevice: RemoveDevice;
  /** Refuses new requests. Those that are being answered, and live updates, go on. */
  pause: () => void;
  /** Stops listening, says goodbye to the phones, and lets the current requests finish. */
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

type Handler = (request: Request, server: Server<Connection>) => Promise<Response | undefined>;

interface HandlerParts {
  sockets: Sockets;
  pairings: Pairings;
  removeDevice: RemoveDevice;
}

function createHandler(options: ServerOptions, parts: HandlerParts): Handler {
  const { sockets, ...forRoutes } = parts;
  const { pairings } = parts;
  const {
    port: _port,
    hosts,
    allowPlainHttp: _plain,
    names = [],
    localLogin,
    pairingSeconds: _seconds,
    now,
    ...services
  } = options;
  const { log, store, version } = services;
  const auth = new Authenticator(store, now, localLogin);
  const requests = new Requests(store, now);
  const known = new Set([...LOOPBACK, ...hosts, ...names].map((name) => name.toLowerCase()));

  const answer: Handler = async (request, server) => {
    checkAddress(request.headers, known);
    checkSize(request.headers);

    const { pathname, searchParams: query } = new URL(request.url);
    if (request.method === "GET" && pathname === "/health") {
      const health: HealthResponse = { ok: services.hub.healthy, version };
      return Response.json(health, { headers: HEADERS });
    }
    if (request.method === "POST" && pathname === EXCHANGE_PATH) {
      return Response.json(await exchange(services, pairings, request), { headers: HEADERS });
    }
    const device = auth.check(request.headers.get("authorization"));
    if (request.method === "GET" && pathname === SOCKET_PATH) {
      sockets.upgrade(request, server, device);
      // The request is a connection now, so there is nothing to answer.
      return undefined;
    }
    for (const { method, path, handle } of ROUTES) {
      const id = method === request.method ? match(path, pathname) : null;
      if (id === null) continue;
      const body = method === "POST" ? await readJson(request) : undefined;
      const result = await handle({ ...services, ...forRoutes, requests, device, query, body, id });
      return result === undefined
        ? new Response(null, { status: 204, headers: HEADERS })
        : Response.json(result, { headers: HEADERS });
    }
    throw new CockpitError("not_found", "This is no longer available.");
  };

  return async (request, server) => {
    try {
      return await answer(request, server);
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
  const { hub, log, store, name, version, now = Date.now } = options;
  const daemon = { id: store.daemonId, name, version };
  const sockets = new Sockets({ hub, log, daemon, now });
  let isPaused = false;
  const pause = (): void => {
    isPaused = true;
  };
  const removeDevice: RemoveDevice = (id, by = LOCAL_DEVICE_ID) => {
    const removed = store.transaction(() => {
      const at = now();
      if (!store.revokeDevice(id, at)) return false;
      const detail = `${store.getDevice(id)?.device.name} (${id})`;
      store.addAudit({ at, action: "device.removed", deviceId: by, detail });
      return true;
    });
    sockets.closeDevice(id);
    return removed;
  };
  const ttlSeconds = options.pairingSeconds ?? 300;
  const pairings = new Pairings({ store, ttlSeconds, removeDevice, now });
  const answer = createHandler(options, { sockets, pairings, removeDevice });
  const handle: Handler = async (request, server) => {
    if (!isPaused) return answer(request, server);
    return reply(new CockpitError("agent_unavailable", "Cockpit is stopping."));
  };
  const servers: Array<Server<Connection>> = [];
  const stop = async (): Promise<void> => {
    pause();
    pairings.cancel();
    sockets.stop();
    const end = performance.now() + STOP_MS;
    const isBusy = () => servers.some((server) => server.pendingRequests > 0);
    while (isBusy() && performance.now() < end) await Bun.sleep(STOP_CHECK_MS);
    // Only now, and only once: after a gentle stop, Bun keeps answering on connections that are open.
    // Not awaited, because it may not end if there was a WebSocket.
    for (const server of servers) void server.stop(true);
  };
  let { port } = options;
  try {
    for (const hostname of options.hosts) {
      const server = Bun.serve<Connection>({
        ...{ hostname, port, idleTimeout: IDLE_SECONDS, development: false },
        // Bun turns this on outside development. Then another program could take over our port.
        reusePort: false,
        maxRequestBodySize: MAX_DISCARD_BYTES,
        fetch: handle,
        websocket: sockets.handler,
      });
      servers.push(server);
      port = server.port ?? port;
    }
  } catch (error) {
    void stop();
    throw error;
  }
  return { port, removeDevice, pause, stop };
}
