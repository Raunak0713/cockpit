// The daemon's core without a server: store, hub, approvals and sessions around one agent.
import { mkdirSync, realpathSync } from "node:fs";
import { join } from "node:path";
import type { DaemonEvent, TimelineItem } from "@cockpit/protocol";
import { AdapterRegistry } from "../../src/adapters/registry.ts";
import type { AgentAdapter } from "../../src/adapters/types.ts";
import { ApprovalManager, type ApprovalManagerOptions } from "../../src/approvals.ts";
import { Hub, type Schedule } from "../../src/hub.ts";
import { Push } from "../../src/push.ts";
import { SessionManager } from "../../src/sessions.ts";
import { Store } from "../../src/store.ts";
import { quietLog } from "./samples.ts";

export interface CoreOptions {
  maxAttached?: number;
  idleDetachMinutes?: number;
  ringSize?: number;
  /** What ntfy answers. */
  pushStatus?: number;
  /** Without it, everything asks. */
  allows?: ApprovalManagerOptions["allows"];
  schedule?: Schedule;
  now?: () => number;
}

export function startCore(home: string, agents: AgentAdapter[], options: CoreOptions = {}) {
  const roots = join(realpathSync(home), "code");
  const cwd = join(roots, "shop");
  mkdirSync(cwd, { recursive: true });
  const { log, warnings } = quietLog();
  const store = new Store({ path: join(home, "state.db"), log });
  const hub = new Hub({ store, log, ringSize: options.ringSize ?? 5_000 });
  const adapters = new AdapterRegistry(agents, log);
  const approvals: ApprovalManager = new ApprovalManager({
    ...{ hub, store, log },
    deliver: (approval, answer) => sessions.deliver(approval, answer),
    ...(options.allows ? { allows: options.allows } : {}),
  });
  const timing = {
    ...(options.schedule ? { schedule: options.schedule } : {}),
    ...(options.now ? { now: options.now } : {}),
  };
  const sessions: SessionManager = new SessionManager({
    ...{ hub, approvals, adapters, log, ...timing },
    roots: [roots],
    maxAttached: options.maxAttached ?? 8,
    idleDetachMinutes: options.idleDetachMinutes ?? 360,
  });
  /** What the phone would get. Nothing leaves the Mac. */
  const pushed: Array<Record<string, unknown>> = [];
  const push = new Push({
    ...{ store, server: "https://ntfy.example" },
    fetch: async (_url, { body }) => {
      pushed.push(JSON.parse(String(body)));
      return new Response(null, { status: options.pushStatus ?? 200 });
    },
  });
  const events: DaemonEvent[] = [];
  hub.subscribe((event) => void events.push(event));

  /** Resolves as soon as the condition holds. Checks after every event, so nothing has to sleep. */
  const until = <T>(what: () => T | undefined | false | null): Promise<T> =>
    new Promise((resolve) => {
      const check = () => {
        const value = what();
        if (!value) return false;
        resolve(value);
        return true;
      };
      if (check()) return;
      const stop = hub.subscribe(() => {
        if (check()) stop();
      });
    });

  const items = (id: string): TimelineItem[] => hub.itemsPage(id, null, 1_000).items;
  const status = (id: string) => hub.getSession(id)?.status;
  const settled = (id: string) =>
    until(() => ["idle", "error"].includes(status(id) ?? "") && status(id));
  const create = (prompt?: string, extra: object = {}) =>
    sessions.create({ agent: "pi", cwd, ...(prompt ? { prompt } : {}), ...extra });
  let count = 0;
  const send = (id: string, text: string, disposition: "auto" | "steer" | "follow_up" = "auto") =>
    sessions.send(id, { clientMsgId: `cm_${++count}`, text, disposition });
  const pending = (id: string, number = 1) =>
    until(() => {
      const open = hub.pendingApprovals(id);
      return open.length >= number && open;
    });
  /** Texts of one kind of item, oldest first. */
  const texts = (id: string, kind: TimelineItem["kind"]) =>
    items(id).flatMap((item) => (item.kind === kind ? [item.text ?? ""] : []));
  const stop = async () => {
    await sessions.shutdown();
    approvals.stop();
    hub.close();
    store.close();
  };
  return {
    ...{
      roots,
      cwd,
      log,
      warnings,
      store,
      hub,
      adapters,
      approvals,
      sessions,
      events,
      push,
      pushed,
    },
    ...{ until, items, status, settled, create, send, pending, texts, stop },
  };
}

export type Core = ReturnType<typeof startCore>;
