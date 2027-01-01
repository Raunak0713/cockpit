// Approval safety heuristics: risk chips computed by the daemon. Spec: §12.4 / O.2 U49–U63.
import { homedir } from "node:os";
import { isAbsolute, relative, resolve, sep } from "node:path";
import type { Approval } from "@cockpit/protocol";

export type Risk = Approval["risk"][number];

const RISK_ORDER: Risk[] = [
  "runs_command",
  "writes_files",
  "network",
  "destructive",
  "outside_repo",
];

const DESTRUCTIVE_PATTERNS: RegExp[] = [
  /\brm\s+(?:-[a-zA-Z]*r[a-zA-Z]*f|-[a-zA-Z]*f[a-zA-Z]*r|--recursive\s+--force)\b/,
  /\bsudo\b/,
  /\bgit\s+reset\s+--hard\b/,
  /\bgit\s+push\b[^\n]*(?:--force\b|\s-f\b)/,
  /\bdd\s+if=/,
  /\bmkfs(?:\.[a-z0-9]+)?\b/,
  /:\s*\(\s*\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/,
  /\bchmod\s+-R\b/,
  /\bkill\s+-9\b/,
  /(?:curl|wget)\b[^\n|]*\|\s*(?:sh|bash|zsh)\b/,
  /(?:^|\s)(?:>|>>)\s*\/(?:etc|usr|bin|sbin|System|Library)\b/,
  /(?:^|\s)(?:>|>>)\s*(?:~|\$HOME)\/\.(?:ssh|aws|config|gnupg)\b/,
  /(?:^|\s)(?:tee|cp|mv|rm|chmod|chown)\b[^\n]*(?:\/etc|\/usr|\/bin|\/sbin|~\/\.ssh|~\/\.aws|~\/\.config|~\/\.gnupg)\b/,
];

const NETWORK_PATTERN = /\b(?:curl|wget|nc|netcat|ssh|scp)\b/;

const SENSITIVE_PATH =
  /^(?:\/etc|\/usr|\/bin|\/sbin|\/System|\/Library)(?:\/|$)|^(?:~|\$HOME)?\/\.(?:ssh|aws|config|gnupg)(?:\/|$)/;

const SHELL_OPERATORS = /[|;&<>]+/;

function normalizeRisks(risks: Risk[]): Risk[] {
  const set = new Set(risks);
  return RISK_ORDER.filter((r) => set.has(r));
}

export function isDestructiveCommand(command: string): boolean {
  return DESTRUCTIVE_PATTERNS.some((re) => re.test(command));
}

function expandHome(p: string, home: string): string {
  if (p === "~") return home;
  if (p.startsWith("~/")) return `${home}/${p.slice(2)}`;
  if (p.startsWith("$HOME")) return `${home}${p.slice(5)}`;
  return p;
}

function looksLikePath(token: string): boolean {
  return token === ".." || token === "~" || token.startsWith("$HOME") || token.includes("/");
}

function isOutsideRepo(rawPath: string, cwd: string, home: string): boolean {
  const expanded = expandHome(rawPath, home);
  const abs = isAbsolute(expanded) ? resolve(expanded) : resolve(cwd, expanded);
  const rel = relative(resolve(cwd), abs);
  return rel === ".." || rel.startsWith(`..${sep}`);
}

export function extractPathTokens(command: string): string[] {
  return command
    .split(/[\s|;&<>()]+/)
    .map((t) => t.replace(/^["']+|["']+$/g, ""))
    .filter((t) => looksLikePath(t) && !t.startsWith("http"));
}

export function isPathOutsideRepo(path: string, cwd: string, home: string = homedir()): boolean {
  return isOutsideRepo(path, cwd, home);
}

export function riskForCommand(command: string, cwd?: string, home: string = homedir()): Risk[] {
  const trimmed = command.trim();
  const risks: Risk[] = ["runs_command"];
  if (isDestructiveCommand(trimmed)) risks.push("destructive");
  if (NETWORK_PATTERN.test(trimmed)) risks.push("network");
  if (cwd) {
    const tokens = extractPathTokens(trimmed);
    if (tokens.some((t) => isOutsideRepo(t, cwd, home))) risks.push("outside_repo");
  }
  return normalizeRisks(risks);
}

export function riskForFileChange(files: string[], cwd?: string, home: string = homedir()): Risk[] {
  const risks: Risk[] = ["writes_files"];
  for (const file of files) {
    if (SENSITIVE_PATH.test(file)) risks.push("destructive");
    if (cwd && isOutsideRepo(file, cwd, home)) risks.push("outside_repo");
  }
  return normalizeRisks(risks);
}

export interface PermissionLike {
  resource: string;
  access: string;
  detail?: string;
}

export function riskForPermissions(
  permissions: PermissionLike[],
  cwd?: string,
  home: string = homedir(),
): Risk[] {
  const risks: Risk[] = [];
  for (const p of permissions) {
    if (p.access === "network" || /\bnetwork\b/i.test(p.resource)) risks.push("network");
    if (p.access === "write") risks.push("writes_files");
    if (p.access === "deny") continue;
    if (SENSITIVE_PATH.test(p.resource)) risks.push("destructive");
    if (cwd && looksLikePath(p.resource) && isOutsideRepo(p.resource, cwd, home)) {
      risks.push("outside_repo");
    }
  }
  return normalizeRisks(risks);
}

export function riskChipsForApproval(approval: Approval, cwd?: string): Risk[] {
  if (approval.kind === "command") {
    return riskForCommand(approval.command ?? approval.title, cwd ?? approval.cwd);
  }
  if (approval.kind === "file_change") {
    return riskForFileChange(
      (approval.files ?? []).map((f) => f.path),
      cwd ?? approval.cwd,
    );
  }
  if (approval.kind === "permissions") {
    return riskForPermissions(approval.permissions ?? [], cwd ?? approval.cwd);
  }
  return normalizeRisks(approval.risk);
}

export function shellSplit(command: string): string[] {
  return command
    .split(SHELL_OPERATORS)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}
