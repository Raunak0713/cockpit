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
    for (const file of ["hub.ts", "store.ts", "approvals.ts", "pairing.ts", "notify.ts", "util"]) {
      expect(core?.existsPaths).toContain(`packages/daemon/src/${file}`);
    }
  });

  test("daemon core no longer names modules the plan renamed", () => {
    expect(rowsFor("packages/daemon/src/events.ts")).toEqual([]);
    expect(rowsFor("packages/daemon/src/push.ts")).toEqual([]);
  });
});
