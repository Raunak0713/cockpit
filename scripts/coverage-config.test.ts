import { describe, expect, test } from "bun:test";
import { THRESHOLDS } from "./coverage.config.ts";

function rowsFor(sf: string): string[] {
  return THRESHOLDS.filter((row) => row.match(sf)).map((row) => row.name);
}

describe("coverage thresholds", () => {
  test("daemon core covers the modules PLAN.md names", () => {
    const files = [
      "hub.ts",
      "store.ts",
      "approvals.ts",
      "sessions.ts",
      "auth.ts",
      "body.ts",
      "requests.ts",
      "pairing.ts",
      "notify.ts",
      "util/redact.ts",
    ];
    for (const file of files) {
      expect(rowsFor(`packages/daemon/src/${file}`)).toEqual(["daemon/core"]);
    }
  });

  test("daemon core applies once one of its modules exists", () => {
    const core = THRESHOLDS.find((row) => row.name === "daemon/core");
    for (const file of [
      "hub.ts",
      "store.ts",
      "approvals.ts",
      "sessions.ts",
      "pairing.ts",
      "notify.ts",
      "util",
    ]) {
      expect(core?.existsPaths).toContain(`packages/daemon/src/${file}`);
    }
  });

  test("daemon core no longer names modules the plan renamed", () => {
    expect(rowsFor("packages/daemon/src/events.ts")).toEqual([]);
    expect(rowsFor("packages/daemon/src/push.ts")).toEqual([]);
  });

  test("the mapper floor applies once one agent has a mapper", () => {
    const mappers = THRESHOLDS.find((row) => row.name === "daemon/adapters/*-map.ts");
    for (const agent of ["pi", "codex", "claude"]) {
      const file = `packages/daemon/src/adapters/${agent}-map.ts`;
      expect(mappers?.existsPaths).toContain(file);
      expect(rowsFor(file)).toEqual(["daemon/adapters/*-map.ts"]);
    }
    expect(mappers?.existsPaths).not.toContain("packages/daemon/src/adapters");
    expect(mappers?.lines).toBe(95);
    expect(rowsFor("packages/daemon/src/adapters/fake.ts")).toEqual(["daemon/adapters IO"]);
  });
});
