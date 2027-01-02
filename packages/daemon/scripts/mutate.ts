// Deterministic mutation runner for critical modules.
// Spec: docs/COCKPIT_PLAN.md Section 14.14.
// Copies nothing: mutates the file in place and always restores it in finally.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { MutationConfig, MutationTarget } from "../../../mutation.config.ts";

export interface Mutant {
  operator: string;
  start: number;
  end: number;
  replacement: string;
  line: number;
}

export interface Operator {
  name: string;
  pattern: RegExp;
  replace: (match: string, groups: string[]) => string | null;
}

export const OPERATORS: Operator[] = [
  {
    name: "eq-flip",
    pattern: /===|!==/g,
    replace: (m) => (m === "===" ? "!==" : "==="),
  },
  {
    name: "rel-flip",
    pattern: /<=|>=|<|>/g,
    replace: (m) => {
      if (m === "<=") return "<";
      if (m === "<") return "<=";
      if (m === ">=") return ">";
      if (m === ">") return ">=";
      return null;
    },
  },
  {
    name: "bool-flip",
    pattern: /\btrue\b|\bfalse\b/g,
    replace: (m) => (m === "true" ? "false" : "true"),
  },
  {
    name: "num-plus",
    pattern: /(?<![\w.])(\d+)(?![\w.])/g,
    replace: (_m, groups) => {
      const raw = groups[0];
      if (raw === undefined) return null;
      const n = Number.parseInt(raw, 10);
      if (!Number.isFinite(n)) return null;
      return String(n + 1);
    },
  },
  {
    name: "string-swap",
    pattern: /"([^"\n]*)"|'([^'\n]*)'/g,
    replace: (m) => {
      const quote = m[0];
      const inner = m.slice(1, -1);
      const swapped = inner.length === 0 ? "mutated" : inner.toUpperCase();
      return `${quote}${swapped}${quote}`;
    },
  },
  {
    name: "logic-flip",
    pattern: /&&|\|\|/g,
    replace: (m) => (m === "&&" ? "||" : "&&"),
  },
];

export function hashContent(...parts: string[]): string {
  const h = createHash("sha256");
  for (const p of parts) h.update(p);
  return h.digest("hex").slice(0, 16);
}

/** Best-effort spans of regex literals on one line, so regex data isn't mutated. */
export function regexLiteralSpans(line: string): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  let inString: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inString) {
      if (ch === "\\") i++;
      else if (ch === inString) inString = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inString = ch;
      continue;
    }
    if (ch === "/" && line[i + 1] === "/") break;
    if (ch === "/") {
      let prev = i - 1;
      while (prev >= 0 && (line[prev] === " " || line[prev] === "\t")) prev--;
      const prevCh = prev >= 0 ? (line[prev] ?? "") : "";
      const canStart =
        prev < 0 ||
        "([,{=:;!&|?+-*%<>".includes(prevCh) ||
        line.slice(Math.max(0, i - 6), i).endsWith("return ");
      if (!canStart) continue;
      let j = i + 1;
      let closed = false;
      while (j < line.length) {
        if (line[j] === "\\") j += 2;
        else if (line[j] === "/") {
          closed = true;
          break;
        } else j++;
      }
      if (!closed) continue;
      let end = j + 1;
      while (end < line.length && /[a-z]/i.test(line[end] ?? "")) end++;
      spans.push([i, end]);
      i = end - 1;
    }
  }
  return spans;
}

function overlaps(a: Mutant, b: Mutant): boolean {
  return a.start < b.end && b.start < a.end;
}

export function generateMutants(source: string, maxMutants = 60): Mutant[] {
  const candidates: Mutant[] = [];
  const lines = source.split("\n");
  const lineOffsets: number[] = [];
  let offset = 0;
  for (const line of lines) {
    lineOffsets.push(offset);
    offset += line.length + 1;
  }
  const isSkippableLine = (line: string): boolean => {
    const t = line.trim();
    return (
      t.startsWith("pattern:") ||
      t.startsWith("/") ||
      t.startsWith("import ") ||
      t.startsWith("} from ") ||
      t.includes(' from "') ||
      t.startsWith("export type ") ||
      t.startsWith("export interface ") ||
      t.startsWith("//") ||
      t.startsWith("*") ||
      t.startsWith("/*") ||
      t.startsWith("type ")
    );
  };

  let inTypeBlock = false;
  let skipNextRegexLine = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const trimmed = line.trim();
    if (skipNextRegexLine) {
      skipNextRegexLine = false;
      continue;
    }
    if (trimmed === "pattern:") {
      skipNextRegexLine = true;
      continue;
    }
    if (inTypeBlock) {
      if (trimmed.startsWith("}")) inTypeBlock = false;
      continue;
    }
    if (/^(?:export\s+)?(?:interface|type)\s/.test(trimmed)) {
      if (!trimmed.includes("}")) inTypeBlock = true;
      continue;
    }
    if (isSkippableLine(line)) continue;
    const base = lineOffsets[i] ?? 0;
    for (const op of OPERATORS) {
      op.pattern.lastIndex = 0;
      let m = op.pattern.exec(line);
      while (m !== null) {
        const replacement = op.replace(
          m[0],
          m.slice(1).map((g) => g ?? ""),
        );
        if (replacement !== null && replacement !== m[0]) {
          const mutant: Mutant = {
            operator: op.name,
            start: base + m.index,
            end: base + m.index + m[0].length,
            replacement,
            line: i + 1,
          };
          const clash = candidates.some((c) => overlaps(c, mutant));
          if (!clash) candidates.push(mutant);
        }
        if (m[0].length === 0) op.pattern.lastIndex++;
        m = op.pattern.exec(line);
      }
    }
  }
  return candidates.slice(0, maxMutants);
}

export function applyMutant(source: string, mutant: Mutant): string {
  return source.slice(0, mutant.start) + mutant.replacement + source.slice(mutant.end);
}

function transpiles(source: string): boolean {
  try {
    new Bun.Transpiler({ loader: "ts" }).transformSync(source);
    return true;
  } catch {
    return false;
  }
}

interface CacheEntry {
  key: string;
  total: number;
  killed: number;
  survivors: Array<{ operator: string; line: number; sample: string }>;
}

interface TargetResult {
  target: MutationTarget;
  total: number;
  killed: number;
  killRate: number;
  survivors: Array<{ operator: string; line: number; sample: string }>;
  cached: boolean;
}

async function runTarget(
  target: MutationTarget,
  root: string,
  cache: Map<string, CacheEntry>,
): Promise<TargetResult> {
  const filePath = resolve(root, target.file);
  const tests = [target.test].flat();
  const missing = [target.file, ...tests].filter((path) => !existsSync(resolve(root, path)));
  if (missing.length > 0) {
    throw new Error(`mutation target missing: ${target.name} (${missing.join(", ")})`);
  }
  const source = readFileSync(filePath, "utf8");
  const testSources = tests.map((path) => readFileSync(resolve(root, path), "utf8"));
  const key = hashContent(source, ...testSources, "mutate-v2");
  const cached = cache.get(target.name);
  if (cached && cached.key === key) {
    return {
      target,
      total: cached.total,
      killed: cached.killed,
      killRate: cached.total === 0 ? 100 : (cached.killed / cached.total) * 100,
      survivors: cached.survivors,
      cached: true,
    };
  }

  const passes = (): boolean =>
    Bun.spawnSync(["bun", "test", ...tests, "--bail"], {
      ...{ cwd: root, stdout: "ignore", stderr: "ignore", timeout: 30_000 },
    }).exitCode === 0;
  // Otherwise every mutant would look caught, and that result would be kept.
  if (!passes()) throw new Error(`${target.name}: its tests fail before anything is changed`);

  const mutants = generateMutants(source).filter((m) => transpiles(applyMutant(source, m)));
  let killed = 0;
  const survivors: Array<{ operator: string; line: number; sample: string }> = [];

  try {
    for (const mutant of mutants) {
      const mutated = applyMutant(source, mutant);
      writeFileSync(filePath, mutated);
      const wasKilled = !passes();
      writeFileSync(filePath, source);
      if (wasKilled) killed++;
      else {
        survivors.push({
          operator: mutant.operator,
          line: mutant.line,
          sample: mutated.slice(mutant.start, mutant.start + 80).split("\n")[0] ?? "",
        });
      }
    }
  } finally {
    writeFileSync(filePath, source);
  }

  const total = mutants.length;
  const killRate = total === 0 ? 100 : (killed / total) * 100;
  cache.set(target.name, { key, total, killed, survivors });
  return { target, total, killed, killRate, survivors, cached: false };
}

export async function runMutationCheck(root: string): Promise<{
  results: TargetResult[];
  overallKillRate: number;
  ok: boolean;
}> {
  const configPath = resolve(root, "mutation.config.ts");
  const config = (await import(pathToFileURL(configPath).href)).default as MutationConfig;
  const cachePath = resolve(root, ".gate/mutation-cache.json");
  const cache = new Map<string, CacheEntry>();
  if (existsSync(cachePath)) {
    try {
      const raw = JSON.parse(readFileSync(cachePath, "utf8")) as Record<string, CacheEntry>;
      for (const [k, v] of Object.entries(raw)) cache.set(k, v);
    } catch {
      // corrupt cache is rebuilt
    }
  }

  const results: TargetResult[] = [];
  for (const target of config.targets) {
    results.push(await runTarget(target, root, cache));
  }

  const totalMutants = results.reduce((s, r) => s + r.total, 0);
  const totalKilled = results.reduce((s, r) => s + r.killed, 0);
  const overallKillRate = totalMutants === 0 ? 100 : (totalKilled / totalMutants) * 100;
  const ok =
    results.every((r) => r.killRate >= r.target.threshold) &&
    overallKillRate >= config.overallThreshold;

  mkdirSync(resolve(root, ".gate"), { recursive: true });
  writeFileSync(cachePath, JSON.stringify(Object.fromEntries(cache), null, 2));
  writeFileSync(
    resolve(root, ".gate/mutation.json"),
    JSON.stringify(
      {
        at: new Date().toISOString(),
        overallKillRate,
        overallThreshold: config.overallThreshold,
        ok,
        results: results.map((r) => ({
          name: r.target.name,
          file: r.target.file,
          total: r.total,
          killed: r.killed,
          killRate: r.killRate,
          threshold: r.target.threshold,
          cached: r.cached,
          survivors: r.survivors,
        })),
      },
      null,
      2,
    ),
  );
  return { results, overallKillRate, ok };
}

function fmt(v: number): string {
  return `${v.toFixed(1)}%`;
}

async function main(): Promise<void> {
  const root = resolve(import.meta.dir, "../../..");
  const check = process.argv.includes("--check");
  const { results, overallKillRate, ok } = await runMutationCheck(root);
  console.log("module                     killed  total   rate    floor   status");
  for (const r of results) {
    const status = r.killRate >= r.target.threshold ? "pass" : "fail";
    const tag = r.cached ? " (cached)" : "";
    console.log(
      `${r.target.name.padEnd(26)} ${String(r.killed).padStart(6)} ${String(r.total).padStart(6)}  ${fmt(r.killRate).padStart(6)}  ${fmt(r.target.threshold).padStart(6)}   ${status}${tag}`,
    );
    for (const s of r.survivors.slice(0, 8)) {
      console.log(`   survivor line ${s.line} [${s.operator}]: ${s.sample}`);
    }
  }
  console.log(`overall kill-rate: ${fmt(overallKillRate)}`);
  if (!ok) {
    console.error("\n✘ mutation kill-rate below threshold");
    if (check) process.exit(1);
    process.exit(1);
  }
  console.log("\n✔ mutation kill-rate thresholds met");
}

if (import.meta.main) {
  await main();
}
