import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  isProductSource,
  THRESHOLDS,
  type ThresholdRow,
  WHOLE_REPO_FLOOR,
} from "./coverage.config.ts";

export interface LcovRecord {
  sf: string;
  linesFound: number;
  linesHit: number;
  functionsFound: number;
  functionsHit: number;
  branchesFound: number | null;
  branchesHit: number | null;
}

export interface Aggregate {
  linesFound: number;
  linesHit: number;
  functionsFound: number;
  functionsHit: number;
  branchesFound: number;
  branchesHit: number;
  hasBranchData: boolean;
}

export interface RowResult {
  name: string;
  status: "pass" | "fail" | "missing" | "skipped";
  detail: string;
  linesPct: number | null;
  functionsPct: number | null;
  branchesPct: number | null;
}

export function parseLcov(content: string): LcovRecord[] {
  const records: LcovRecord[] = [];
  let current: Partial<LcovRecord> | null = null;
  const num = (line: string): number => {
    const v = Number.parseInt(line.slice(line.indexOf(":") + 1), 10);
    return Number.isFinite(v) ? v : 0;
  };
  for (const raw of content.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith("SF:")) {
      current = {
        sf: line.slice(3).trim().replace(/^\.\//, ""),
        linesFound: 0,
        linesHit: 0,
        functionsFound: 0,
        functionsHit: 0,
        branchesFound: null,
        branchesHit: null,
      };
    } else if (line === "end_of_record" && current) {
      if (current.sf) records.push(current as LcovRecord);
      current = null;
    } else if (current) {
      if (line.startsWith("LF:")) current.linesFound = num(line);
      else if (line.startsWith("LH:")) current.linesHit = num(line);
      else if (line.startsWith("FNF:")) current.functionsFound = num(line);
      else if (line.startsWith("FNH:")) current.functionsHit = num(line);
      else if (line.startsWith("BRF:")) current.branchesFound = num(line);
      else if (line.startsWith("BRH:")) current.branchesHit = num(line);
    }
  }
  return records;
}

export function aggregate(records: LcovRecord[]): Aggregate {
  const agg: Aggregate = {
    linesFound: 0,
    linesHit: 0,
    functionsFound: 0,
    functionsHit: 0,
    branchesFound: 0,
    branchesHit: 0,
    hasBranchData: false,
  };
  for (const r of records) {
    agg.linesFound += r.linesFound;
    agg.linesHit += r.linesHit;
    agg.functionsFound += r.functionsFound;
    agg.functionsHit += r.functionsHit;
    if (r.branchesFound !== null && r.branchesHit !== null) {
      agg.hasBranchData = true;
      agg.branchesFound += r.branchesFound;
      agg.branchesHit += r.branchesHit;
    }
  }
  return agg;
}

const pct = (hit: number, found: number): number => {
  if (found === 0) return 100;
  return (hit / found) * 100;
};

export function evaluateRow(row: ThresholdRow, records: LcovRecord[], root: string): RowResult {
  const base = { name: row.name, linesPct: null, functionsPct: null, branchesPct: null };
  const applies = row.existsPaths.some((p) => existsSync(resolve(root, p)));
  if (!applies) {
    return { ...base, status: "skipped", detail: "not present yet" };
  }
  const matched = records.filter((r) => row.match(r.sf));
  if (matched.length === 0) {
    return { ...base, status: "missing", detail: "no coverage data for existing sources" };
  }
  const agg = aggregate(matched);
  const linesPct = pct(agg.linesHit, agg.linesFound);
  const functionsPct = pct(agg.functionsHit, agg.functionsFound);
  const branchesPct = agg.hasBranchData ? pct(agg.branchesHit, agg.branchesFound) : null;
  const problems: string[] = [];
  if (linesPct < row.lines) problems.push(`lines ${linesPct.toFixed(1)}% < ${row.lines}%`);
  if (functionsPct < row.functions) {
    problems.push(`functions ${functionsPct.toFixed(1)}% < ${row.functions}%`);
  }
  if (row.branches !== null && branchesPct !== null && branchesPct < row.branches) {
    problems.push(`branches ${branchesPct.toFixed(1)}% < ${row.branches}%`);
  }
  if (problems.length > 0) {
    return {
      ...base,
      status: "fail",
      detail: problems.join("; "),
      linesPct,
      functionsPct,
      branchesPct,
    };
  }
  return {
    ...base,
    status: "pass",
    detail: `${matched.length} file(s)`,
    linesPct,
    functionsPct,
    branchesPct,
  };
}

export function evaluateRepo(
  records: LcovRecord[],
  root: string,
): {
  rows: RowResult[];
  overall: RowResult;
  ok: boolean;
} {
  const rows = THRESHOLDS.map((row) => evaluateRow(row, records, root));
  const product = records.filter((r) => isProductSource(r.sf));
  const agg = aggregate(product);
  const linesPct = pct(agg.linesHit, agg.linesFound);
  const functionsPct = pct(agg.functionsHit, agg.functionsFound);
  const branchesPct = agg.hasBranchData ? pct(agg.branchesHit, agg.branchesFound) : null;
  const problems: string[] = [];
  if (agg.linesFound === 0) {
    problems.push("no coverage data at all");
  } else {
    if (linesPct < WHOLE_REPO_FLOOR.lines) {
      problems.push(`lines ${linesPct.toFixed(1)}% < ${WHOLE_REPO_FLOOR.lines}%`);
    }
    if (functionsPct < WHOLE_REPO_FLOOR.functions) {
      problems.push(`functions ${functionsPct.toFixed(1)}% < ${WHOLE_REPO_FLOOR.functions}%`);
    }
    if (branchesPct !== null && branchesPct < WHOLE_REPO_FLOOR.branches) {
      problems.push(`branches ${branchesPct.toFixed(1)}% < ${WHOLE_REPO_FLOOR.branches}%`);
    }
  }
  const overall: RowResult = {
    name: "whole repo",
    status: problems.length === 0 ? "pass" : "fail",
    detail: problems.length === 0 ? `${product.length} files` : problems.join("; "),
    linesPct,
    functionsPct,
    branchesPct,
  };
  const ok =
    rows.every((r) => r.status !== "fail" && r.status !== "missing") && overall.status === "pass";
  return { rows, overall, ok };
}

const fmt = (v: number | null): string => (v === null ? "  n/a " : `${v.toFixed(1)}%`.padStart(7));

export function formatReport(rows: RowResult[], overall: RowResult): string {
  const lines: string[] = [];
  lines.push("area                          lines    funcs  branches  status");
  for (const r of rows) {
    lines.push(
      `${r.name.padEnd(28)} ${fmt(r.linesPct)} ${fmt(r.functionsPct)} ${fmt(r.branchesPct)}  ${r.status} (${r.detail})`,
    );
  }
  lines.push(
    `${overall.name.padEnd(28)} ${fmt(overall.linesPct)} ${fmt(overall.functionsPct)} ${fmt(overall.branchesPct)}  ${overall.status} (${overall.detail})`,
  );
  return lines.join("\n");
}

function main(): void {
  const root = process.cwd();
  const lcovPath = resolve(root, ".gate/coverage/lcov.info");
  if (!existsSync(lcovPath)) {
    console.error(`✘ coverage:check — missing ${lcovPath} (run bun run coverage first)`);
    process.exit(1);
  }
  const records = parseLcov(readFileSync(lcovPath, "utf8"));
  const { rows, overall, ok } = evaluateRepo(records, root);
  console.log(formatReport(rows, overall));
  if (!ok) {
    console.error("\n✘ coverage:check failed");
    process.exit(1);
  }
  console.log("\n✔ coverage thresholds met");
}

if (import.meta.main) {
  main();
}
