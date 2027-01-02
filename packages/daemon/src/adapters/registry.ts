// The agents this daemon can use.
import { AGENT_KINDS, type AgentHealth, type AgentKind } from "@cockpit/protocol";
import { CockpitError } from "../errors.ts";
import type { Logger } from "../util/log.ts";
import { FakeAdapter } from "./fake.ts";
import { PiAdapter, type PiAdapterOptions } from "./pi.ts";
import type { AgentAdapter } from "./types.ts";

const MISSING = "Cockpit can't use this agent yet.";

export class AdapterRegistry {
  private readonly adapters: Map<AgentKind, AgentAdapter>;
  private readonly log: Logger;

  constructor(adapters: AgentAdapter[], log: Logger) {
    this.adapters = new Map(adapters.map((adapter) => [adapter.agent, adapter]));
    this.log = log;
  }

  get(agent: AgentKind): AgentAdapter {
    const adapter = this.adapters.get(agent);
    if (!adapter) throw new CockpitError("agent_unavailable", MISSING);
    return adapter;
  }

  /** One broken agent doesn't hide the others. */
  async health(): Promise<Record<AgentKind, AgentHealth>> {
    const check = async (agent: AgentKind): Promise<[AgentKind, AgentHealth]> => {
      const adapter = this.adapters.get(agent);
      if (!adapter) return [agent, { available: false, detail: MISSING }];
      try {
        return [agent, await adapter.health()];
      } catch (error) {
        this.log.warn("could not check an agent", { agent, error });
        return [agent, { available: false, detail: "Could not check this agent." }];
      }
    };
    return Object.fromEntries(await Promise.all(AGENT_KINDS.map(check))) as Record<
      AgentKind,
      AgentHealth
    >;
  }

  async shutdown(): Promise<void> {
    for (const result of await Promise.allSettled(
      [...this.adapters.values()].map((adapter) => adapter.shutdown()),
    )) {
      if (result.status === "rejected") {
        this.log.error("could not close an agent", { error: result.reason });
      }
    }
  }
}

/** The fake agent is for development, so it has to be asked for. It then takes the place of pi. */
export function createRegistry(
  env: Record<string, string | undefined>,
  log: Logger,
  pi: Omit<PiAdapterOptions, "env" | "log">,
): AdapterRegistry {
  return new AdapterRegistry(
    [env.COCKPIT_FAKE_AGENT === "1" ? new FakeAdapter() : new PiAdapter({ ...pi, env, log })],
    log,
  );
}
