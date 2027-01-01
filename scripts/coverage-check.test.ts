import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ThresholdRow } from "./coverage.config.ts";
import {
  aggregate,
  evaluateRepo,
  evaluateRow,
  formatReport,
  type LcovRecord,
  parseLcov,
} from "./coverage-check.ts";

const SAMPLE_LCOV = [
  "TN:",
  "SF:packages/protocol/src/ids.ts",
  "FNF:2",
  "FNH:2",
  "DA:1,3",
  "LF:4",
  "LH:4",
  "end_of_record",
  "TN:",
  "SF:packages/daemon/src/util/ring.ts",
  "FNF:4",
  "FNH:2",
  "DA:1,1",
  "LF:8",
  "LH:4",
  "end_of_record",
].join("\n");

function record(partial: Partial<LcovRecord>): LcovRecord {
  return {
    sf: "packages/protocol/src/x.ts",
    linesFound: 10,
    linesHit: 10,
    functionsFound: 2,
    functionsHit: 2,
    branchesFound: null,
    branchesHit: null,
    ...partial,
  };
}

describe("parseLcov", () => {
  test("parses records with SF, LF/LH, FNF/FNH and no branch data", () => {
    const records = parseLcov(SAMPLE_LCOV);
    expect(records.length).toBe(2);
    expect(records[0]?.sf).toBe("packages/protocol/src/ids.ts");
    expect(records[0]?.linesHit).toBe(4);
    expect(records[0]?.functionsFound).toBe(2);
    expect(records[1]?.linesFound).toBe(8);
  });

  test("parses branch counters when present and strips ./ prefix", () => {
    const lcov = [
      "SF:./packages/daemon/src/util/diff.ts",
      "LF:10",
      "LH:9",
      "FNF:2",
      "FNH:2",
      "BRF:4",
      "BRH:3",
      "end_of_record",
    ].join("\n");
    const [rec] = parseLcov(lcov);
    expect(rec?.sf).toBe("packages/daemon/src/util/diff.ts");
    expect(rec?.branchesFound).toBe(4);
    expect(rec?.branchesHit).toBe(3);
  });

  test("ignores empty or malformed content without throwing", () => {
    expect(parseLcov("")).toEqual([]);
    expect(parseLcov("garbage\nlines")).toEqual([]);
  });
});

describe("aggregate", () => {
  test("sums counters and marks branch data only when present", () => {
    const records = parseLcov(SAMPLE_LCOV);
    const agg = aggregate(records);
    expect(agg.linesFound).toBe(12);
    expect(agg.linesHit).toBe(8);
    expect(agg.functionsFound).toBe(6);
    expect(agg.hasBranchData).toBe(false);
  });
});

describe("evaluateRow", () => {
  const rootDir = mkdtempSync(join(tmpdir(), "cockpit-cov-"));
  mkdirSync(join(rootDir, "packages/protocol/src"), { recursive: true });

  test("skips rows whose directory does not exist", () => {
    const row: ThresholdRow = {
      name: "future",
      existsPaths: ["apps/mobile/src/state"],
      match: (sf) => sf.startsWith("apps/mobile/src/state/"),
      lines: 90,
      branches: 85,
      functions: 90,
    };
    expect(evaluateRow(row, [], rootDir).status).toBe("skipped");
  });

  test("fails when the directory exists but no coverage data matched", () => {
    const row: ThresholdRow = {
      name: "protocol",
      existsPaths: ["packages/protocol/src"],
      match: (sf) => sf.startsWith("packages/protocol/src/"),
      lines: 95,
      branches: 90,
      functions: 95,
    };
    expect(evaluateRow(row, [], rootDir).status).toBe("missing");
  });

  test("passes at threshold and fails below lines or functions floor", () => {
    const row: ThresholdRow = {
      name: "protocol",
      existsPaths: ["packages/protocol/src"],
      match: (sf) => sf.startsWith("packages/protocol/src/"),
      lines: 95,
      branches: 90,
      functions: 95,
    };
    const good = [record({ linesFound: 100, linesHit: 96, functionsFound: 20, functionsHit: 19 })];
    expect(evaluateRow(row, good, rootDir).status).toBe("pass");
    const badLines = [record({ linesFound: 100, linesHit: 80 })];
    const res = evaluateRow(row, badLines, rootDir);
    expect(res.status).toBe("fail");
    expect(res.detail).toContain("lines");
    const badFns = [record({ functionsFound: 10, functionsHit: 5 })];
    expect(evaluateRow(row, badFns, rootDir).status).toBe("fail");
  });

  test("enforces branch floor only when branch data exists", () => {
    const row: ThresholdRow = {
      name: "protocol",
      existsPaths: ["packages/protocol/src"],
      match: (sf) => sf.startsWith("packages/protocol/src/"),
      lines: 95,
      branches: 90,
      functions: 95,
    };
    const noBranch = [record({ branchesFound: null, branchesHit: null })];
    expect(evaluateRow(row, noBranch, rootDir).status).toBe("pass");
    const lowBranch = [record({ branchesFound: 10, branchesHit: 5 })];
    expect(evaluateRow(row, lowBranch, rootDir).status).toBe("fail");
  });
});

describe("evaluateRepo", () => {
  test("fails when there is no coverage data at all", () => {
    const dir = mkdtempSync(join(tmpdir(), "cockpit-cov-empty-"));
    try {
      const { ok, overall } = evaluateRepo([], dir);
      expect(ok).toBe(false);
      expect(overall.detail).toContain("no coverage data");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("formatReport renders header and every row", () => {
    const report = formatReport(
      [
        {
          name: "protocol/src",
          status: "pass",
          detail: "1 file(s)",
          linesPct: 100,
          functionsPct: 100,
          branchesPct: null,
        },
      ],
      {
        name: "whole repo",
        status: "pass",
        detail: "1 files",
        linesPct: 100,
        functionsPct: 100,
        branchesPct: null,
      },
    );
    expect(report).toContain("area");
    expect(report).toContain("protocol/src");
    expect(report).toContain("whole repo");
  });
});
