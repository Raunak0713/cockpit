// Deterministic fixture scrubber. Spec: docs/COCKPIT_PLAN.md Section 14.2 / 14.18.
// Modes:
//   --check            verify every fixture is scrubbed (gate step)
//   --write            scrub fixtures in place
//   --root <dir>       operate on another repo root (tests)

import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { Glob } from "bun";

export const PLACEHOLDER_HOME = "<HOME>";
export const PLACEHOLDER_TOKEN = "<TOKEN>";
export const PLACEHOLDER_EMAIL = "<EMAIL>";
export const PLACEHOLDER_TEMP = "<TMP>";
export const PLACEHOLDER_ADDRESS = "https://provider.example/v1";

/** A model provider's address, unless it is a well-known public one. */
const PROVIDER_ADDRESS =
  /("baseUrl"\s*:\s*")(?!https:\/\/(?:api\.(?:anthropic|openai|deepseek)\.com|provider\.example)[/"])[^"]+"/g;

interface Redactor {
  name: string;
  re: RegExp;
  replace: (...args: string[]) => string;
}

const REDACTORS: Redactor[] = [
  {
    name: "bearer",
    re: /\b(Bearer\s+)(?!(?:<TOKEN>))[A-Za-z0-9._~+/=-]{6,}/gi,
    replace: (_m, prefix) => `${prefix ?? ""}${PLACEHOLDER_TOKEN}`,
  },
  {
    name: "openai-key",
    re: /\bsk-(?:proj-)?(?!(?:<TOKEN>))[A-Za-z0-9_-]{8,}/g,
    replace: (m) => `${m.startsWith("sk-proj-") ? "sk-proj-" : "sk-"}${PLACEHOLDER_TOKEN}`,
  },
  {
    name: "github-token",
    re: /\b(?:ghp|gho|ghu|ghs|ghr)_(?!(?:<TOKEN>))[A-Za-z0-9]{10,}|github_pat_(?!(?:<TOKEN>))[A-Za-z0-9_]{10,}/g,
    replace: (m) =>
      `${m.startsWith("github_pat_") ? "github_pat_" : m.slice(0, 4)}${PLACEHOLDER_TOKEN}`,
  },
  {
    name: "slack-token",
    re: /\bxox[baprs]-(?!(?:<TOKEN>))[A-Za-z0-9-]{8,}/g,
    replace: (m) => `${m.slice(0, 5)}${PLACEHOLDER_TOKEN}`,
  },
  {
    name: "aws-key",
    re: /\bAKIA(?!(?:<TOKEN>))[A-Z0-9]{12,}/g,
    replace: () => `AKIA${PLACEHOLDER_TOKEN}`,
  },
  {
    name: "json-secret",
    re: /"((?:api_?key|access_token|refresh_token|token|password|secret))"\s*:\s*"[^"]*"/gi,
    replace: (_m, key) => `"${key ?? "token"}": "${PLACEHOLDER_TOKEN}"`,
  },
  {
    name: "query-secret",
    re: /\b(api_?key|access_token|refresh_token|token|password|secret)=([^\s&"'<>][^\s&"']*)/gi,
    replace: (_m, key) => `${key ?? "token"}=${PLACEHOLDER_TOKEN}`,
  },
  {
    name: "home-path",
    re: /\/(?:Users|home)\/[A-Za-z0-9._-]+/g,
    replace: () => PLACEHOLDER_HOME,
  },
  {
    // macOS gives every user their own temp folder name.
    name: "temp-path",
    re: /(?:\/private)?\/var\/folders\/[A-Za-z0-9_+-]+\/[A-Za-z0-9_+-]+/g,
    replace: () => PLACEHOLDER_TEMP,
  },
  {
    name: "provider-address",
    re: PROVIDER_ADDRESS,
    replace: (_m, prefix) => `${prefix}${PLACEHOLDER_ADDRESS}"`,
  },
  {
    name: "email",
    re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    replace: () => PLACEHOLDER_EMAIL,
  },
];

export function redactText(input: string): string {
  let out = input;
  for (const r of REDACTORS) {
    out = out.replace(r.re, r.replace);
  }
  return out;
}

// Patterns that must not appear in a committed fixture.
const SECRET_CHECKS: Array<{ name: string; re: RegExp }> = [
  { name: "bearer", re: /\bBearer\s+(?!<TOKEN>)[A-Za-z0-9._~+/=-]{6,}/i },
  { name: "openai-key", re: /\bsk-(?:proj-)?(?!<TOKEN>)[A-Za-z0-9_-]{8,}/ },
  {
    name: "github-token",
    re: /\b(?:ghp|gho|ghu|ghs|ghr)_(?!<TOKEN>)[A-Za-z0-9]{10,}|github_pat_(?!<TOKEN>)[A-Za-z0-9_]{10,}/,
  },
  { name: "slack-token", re: /\bxox[baprs]-(?!<TOKEN>)[A-Za-z0-9-]{8,}/ },
  { name: "aws-key", re: /\bAKIA(?!<TOKEN>)[A-Z0-9]{12,}/ },
  {
    name: "json-secret",
    re: /"(?:api_?key|access_token|refresh_token|token|password|secret)"\s*:\s*"(?!<TOKEN>)[^"]+"/i,
  },
  {
    name: "query-secret",
    re: /\b(?:api_?key|access_token|refresh_token|token|password|secret)=(?!<TOKEN>)[^\s&"']+/i,
  },
  { name: "home-path", re: /\/(?:Users|home)\/[A-Za-z0-9._-]+/ },
  { name: "temp-path", re: /\/var\/folders\/[A-Za-z0-9_+-]+/ },
  { name: "provider-address", re: new RegExp(PROVIDER_ADDRESS.source) },
  // A list of someone's own skills can't be cleaned up. Record again with --no-skills.
  { name: "skills", re: /"source"\s*:\s*"skill"|<available_skills>/ },
  { name: "email", re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/ },
];

export function findSecretPatterns(text: string): string[] {
  const hits: string[] = [];
  for (const check of SECRET_CHECKS) {
    if (check.re.test(text)) hits.push(check.name);
  }
  return hits;
}

const SKIP_PREFIXES = ["node_modules/", ".git/", ".gate/", "coverage/", "dist/"];

function isSkipped(relPath: string): boolean {
  const normalized = relPath.replaceAll("\\", "/");
  return SKIP_PREFIXES.some((p) => normalized.startsWith(p) || normalized.includes(`/${p}`));
}

export async function collectFixtures(root: string): Promise<string[]> {
  const glob = new Glob("**/fixtures/**/*");
  const files: string[] = [];
  for await (const file of glob.scan({ cwd: root, onlyFiles: true })) {
    if (isSkipped(file)) continue;
    files.push(file);
  }
  return files.sort();
}

export interface ScrubResult {
  checked: number;
  changed: string[];
  findings: Array<{ file: string; patterns: string[] }>;
}

export async function scrubRepo(root: string, write: boolean): Promise<ScrubResult> {
  const files = await collectFixtures(root);
  const result: ScrubResult = { checked: files.length, changed: [], findings: [] };
  for (const file of files) {
    const abs = resolve(root, file);
    const text = readFileSync(abs, "utf8");
    const cleaned = redactText(text);
    if (write) {
      if (cleaned !== text) {
        writeFileSync(abs, cleaned);
        result.changed.push(file);
      }
      const afterPatterns = findSecretPatterns(cleaned);
      if (afterPatterns.length > 0) result.findings.push({ file, patterns: afterPatterns });
    } else {
      const patterns = findSecretPatterns(text);
      if (patterns.length > 0) result.findings.push({ file, patterns });
    }
  }
  return result;
}

export async function checkRepo(root: string): Promise<ScrubResult> {
  return scrubRepo(root, false);
}

async function main(): Promise<void> {
  const rootArgIdx = process.argv.indexOf("--root");
  const root = rootArgIdx >= 0 ? resolve(process.argv[rootArgIdx + 1] ?? ".") : process.cwd();
  const write = process.argv.includes("--write");
  const result = write ? await scrubRepo(root, true) : await checkRepo(root);
  if (write) {
    console.log(`scrub-fixtures: ${result.changed.length} file(s) scrubbed of ${result.checked}`);
  }
  if (result.findings.length > 0) {
    for (const f of result.findings) {
      console.error(`✘ ${f.file}: unredacted secret patterns [${f.patterns.join(", ")}]`);
    }
    console.error(`\n✘ scrub check failed: ${result.findings.length} fixture file(s) leak secrets`);
    process.exit(1);
  }
  console.log(`scrub:check ok — ${result.checked} fixture file(s) clean`);
}

if (import.meta.main) {
  await main();
}
