// Fails if a committed test or fixture contains a forbidden bypass pattern.
// Rule: see docs/COCKPIT_PLAN.md Section 14.20.
import { Glob } from "bun";

export interface Finding {
  file: string;
  id: string;
  why: string;
}

export const FORBIDDEN: ReadonlyArray<{ id: string; re: RegExp; why: string }> = [
  {
    id: "skip-only-todo",
    re: /\b(?:test|describe|it)\.(?:skip|todo|only)\b/,
    why: "skip/only/todo forbidden",
  },
  {
    id: "x-test",
    re: /\b(?:xtest|xdescribe|fit|fdescribe)\s*\(/,
    why: "focus/skip wrappers forbidden",
  },
  {
    id: "vacuous-true",
    re: /expect\(\s*true\s*\)/,
    why: "vacuous assertion",
  },
  {
    id: "vacuous-one",
    re: /expect\(\s*1\s*\)\.toBe\(\s*1\s*\)/,
    why: "vacuous assertion",
  },
  {
    id: "empty-catch",
    re: /catch\s*(?:\([^)]*\))?\s*\{\s*\}/,
    why: "empty catch swallows failure",
  },
  {
    id: "type-silencing",
    re: /@ts-(?:ignore|expect-error)|as\s+any\b/,
    why: "type silencing in tests",
  },
  {
    id: "lint-silencing",
    re: /biome-ignore|eslint-disable/,
    why: "lint silencing in tests",
  },
  {
    id: "gate-bypass",
    re: /--no-verify/,
    why: "gate bypass mention",
  },
  {
    id: "process-exit-zero",
    re: /process\.exit\(\s*0\s*\)/,
    why: "hiding failure via exit 0",
  },
  {
    id: "only-call",
    re: /\.only\s*\(/,
    why: "focused test excludes others",
  },
];

export function scanText(content: string): Array<{ id: string; why: string }> {
  const hits: Array<{ id: string; why: string }> = [];
  for (const rule of FORBIDDEN) {
    if (rule.re.test(content)) hits.push({ id: rule.id, why: rule.why });
  }
  return hits;
}

const SKIP_PREFIXES = ["node_modules/", ".git/", ".gate/", "coverage/", "dist/"];

function isSkipped(relPath: string): boolean {
  const normalized = relPath.replaceAll("\\", "/");
  return SKIP_PREFIXES.some((p) => normalized.startsWith(p) || normalized.includes(`/${p}`));
}

export async function collectTargets(root: string): Promise<string[]> {
  const targets = new Set<string>();
  const globs = ["**/*.{test,spec}.{ts,tsx}", "**/fixtures/**/*"];
  for (const pattern of globs) {
    const glob = new Glob(pattern);
    for await (const file of glob.scan({ cwd: root, onlyFiles: true })) {
      if (isSkipped(file)) continue;
      targets.add(file);
    }
  }
  return [...targets].sort();
}

export async function scanRepo(root: string): Promise<Finding[]> {
  const findings: Finding[] = [];
  for (const file of await collectTargets(root)) {
    const content = await Bun.file(`${root}/${file}`).text();
    for (const hit of scanText(content)) {
      findings.push({ file, id: hit.id, why: hit.why });
    }
  }
  return findings;
}

async function main(): Promise<void> {
  const root = process.cwd();
  const findings = await scanRepo(root);
  if (findings.length > 0) {
    for (const f of findings) {
      console.error(`✘ ${f.file}: ${f.why} [${f.id}]`);
    }
    console.error(`\n✘ scan:tests failed: ${findings.length} finding(s)`);
    process.exit(1);
  }
  console.log("scan:tests ok — 0 findings");
}

if (import.meta.main) {
  await main();
}
