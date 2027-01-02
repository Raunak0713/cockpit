import { describe, expect, test } from "bun:test";
import { FakeAdapter } from "../../src/adapters/fake.ts";
import { PiAdapter } from "../../src/adapters/pi.ts";
import { AdapterRegistry, createRegistry } from "../../src/adapters/registry.ts";
import { defaultConfig } from "../../src/config.ts";
import { quietLog } from "../helpers/samples.ts";

class BrokenAdapter extends FakeAdapter {
  override health(): never {
    throw new Error("no such program");
  }
  override shutdown(): Promise<void> {
    return Promise.reject(new Error("stuck"));
  }
}

describe("createRegistry", () => {
  const pi = { config: defaultConfig().agents.pi };

  test("has the fake agent only when asked, and pi otherwise", async () => {
    const { log } = quietLog();
    for (const env of [{}, { COCKPIT_FAKE_AGENT: "0" }, { COCKPIT_FAKE_AGENT: "true" }]) {
      const registry = createRegistry(env, log, pi);
      expect(registry.get("pi")).toBeInstanceOf(PiAdapter);
      expect(() => registry.get("codex")).toThrow(
        expect.objectContaining({ code: "agent_unavailable" }),
      );
      // There is no PATH to find it on.
      expect((await registry.health()).pi.available).toBe(false);
    }
    const registry = createRegistry({ COCKPIT_FAKE_AGENT: "1" }, log, pi);
    expect(registry.get("pi")).toBeInstanceOf(FakeAdapter);
    expect(await registry.health()).toMatchObject({
      pi: { available: true },
      codex: { available: false, detail: "Cockpit can't use this agent yet." },
      claude: { available: false },
    });
  });
});

test("one broken agent is reported and doesn't stop the rest", async () => {
  const { log, warnings } = quietLog();
  const registry = new AdapterRegistry([new BrokenAdapter()], log);
  expect((await registry.health()).pi).toEqual({
    available: false,
    detail: "Could not check this agent.",
  });
  await registry.shutdown();
  expect(warnings()).toEqual(["could not check an agent", "could not close an agent"]);
});
