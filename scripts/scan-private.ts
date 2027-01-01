// Fails when a tracked file holds personal details: a real home path, a real tailnet address, or a
// line from .gate/private-patterns.txt. Spec: PLAN.md M0-06. This repo and its CI logs are public,
// so findings name the place and never the text.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface Finding {
  file: string;
  /** 0 when the file name itself is the problem. */
  line: number;
  rule: string;
}

type Env = Record<string, string | undefined>;

/** Git ignores `.gate`, so your own name and email can go here, one per line. */
export const PATTERNS_FILE = ".gate/private-patterns.txt";

const PLACEHOLDER_NAMES = new Set(["you", "dev", "alice", "other", "u", "user", "Shared"]);
const PLACEHOLDER_TAILNETS = new Set(["tailnet", "example"]);

const HOME_PATH = /(?<![\w.])\/(?:Users|home)\/([A-Za-z0-9._-]+)/g;
/** pi and Claude name their session folders after the path, with dashes. */
const HOME_FOLDER_NAME = /(?<=^|[\s/"'`-])-Users-([A-Za-z0-9._]+)/g;
const TAILNET_ADDRESS = /[a-z0-9-]+\.([a-z0-9-]+)\.ts\.net\b/gi;

export function parsePatterns(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"));
}

function hasReal(line: string, pattern: RegExp, placeholders: Set<string>): boolean {
  return [...line.matchAll(pattern)].some(([, name]) => !placeholders.has(name ?? ""));
}

/** Plain text match, any case, but not inside a longer word. */
function hasWord(line: string, text: string): boolean {
  const literal = text.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
  return new RegExp(`(?<![A-Za-z0-9])${literal}(?![A-Za-z0-9])`, "i").test(line);
}

export function scanLine(line: string, patterns: string[]): string[] {
  const rules: string[] = [];
  if (
    hasReal(line, HOME_PATH, PLACEHOLDER_NAMES) ||
    hasReal(line, HOME_FOLDER_NAME, PLACEHOLDER_NAMES)
  ) {
    rules.push("home path");
  }
  if (hasReal(line, TAILNET_ADDRESS, PLACEHOLDER_TAILNETS)) rules.push("tailnet address");
  patterns.forEach((pattern, i) => {
    if (hasWord(line, pattern)) rules.push(`private pattern ${i + 1}`);
  });
  return rules;
}

function git(root: string, env: Env, args: string[], okCodes: number[]): string {
  const run = Bun.spawnSync(["git", ...args], { cwd: root, env, stdout: "pipe", stderr: "pipe" });
  if (run.exitCode === null || !okCodes.includes(run.exitCode)) {
    throw new Error(`git ${args[0]} failed: ${run.stderr.toString().trim()}`);
  }
  return run.stdout.toString();
}

export function scanRepo(root: string, env: Env = process.env): Finding[] {
  const patternsPath = join(root, PATTERNS_FILE);
  const patterns = existsSync(patternsPath)
    ? parsePatterns(readFileSync(patternsPath, "utf8"))
    : [];
  const findings: Finding[] = [];

  for (const file of git(root, env, ["ls-files", "-z"], [0]).split("\0")) {
    for (const rule of scanLine(file, patterns)) {
      findings.push({ file: "(hidden file name)", line: 0, rule: `${rule} in a file name` });
    }
  }

  // Every line of every tracked text file, read from the index: that is what gets committed.
  // Exit code 1 only means there were no lines.
  const lines = git(root, env, ["grep", "--cached", "-I", "-n", "-z", "-e", ""], [0, 1]);
  for (const entry of lines.split("\n")) {
    const match = /^([^\0]+)\0(\d+)[\0:](.*)$/s.exec(entry);
    if (!match) continue;
    const [, file = "", line = "", text = ""] = match;
    for (const rule of scanLine(text, patterns)) findings.push({ file, line: Number(line), rule });
  }
  return findings;
}

export function formatFinding({ file, line, rule }: Finding): string {
  return line === 0 ? `${file}: ${rule}` : `${file}:${line}: ${rule}`;
}

function main(): void {
  const findings = scanRepo(process.cwd());
  if (findings.length > 0) {
    for (const finding of findings) console.error(`✘ ${formatFinding(finding)}`);
    console.error(
      `\n✘ scan:private failed: ${findings.length} finding(s). Use /Users/you instead.`,
    );
    process.exit(1);
  }
  console.log("scan:private ok — no personal details in tracked files");
}

if (import.meta.main) {
  main();
}
