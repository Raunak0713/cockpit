// Approval safety heuristics: risk chips computed by the daemon. Spec: PLAN.md M0-05 / O.2 U49–U63.
// Labels are only hints. Nothing is ever approved because a label is missing.
import { homedir } from "node:os";
import { isAbsolute, relative, resolve, sep } from "node:path";
import type { Approval } from "@cockpit/protocol";
import { type CommandContext, isKnownProgram, scanCommand } from "./command-rules.ts";

export type Risk = Approval["risk"][number];

const RISK_ORDER: Risk[] = [
  "runs_command",
  "writes_files",
  "network",
  "destructive",
  "outside_repo",
  "opaque",
];

/** Changing these breaks the Mac or exposes keys. macOS ignores case in paths. */
const SYSTEM_PATH = /^\/(?:private\/)?(?:etc|usr|bin|sbin|System|Library)(?:\/|$)|^\/$/i;
const KEY_PATH =
  /^(?:\/(?:Users|home)\/[^/]+|(?:\/var)?\/root|~[^/]*)?\/\.(?:ssh|aws|config|gnupg)(?:\/|$)/i;

const SHELL_OPERATORS = /[|;&<>]+/;

/** Each label once, in a fixed order. */
export function normalizeRisks(risks: Risk[]): Risk[] {
  const set = new Set(risks);
  return RISK_ORDER.filter((r) => set.has(r));
}

function commandContext(cwd: string | undefined, home: string): CommandContext {
  return { isSensitive: (path) => isSensitivePath(path, cwd, home) };
}

export function isDestructiveCommand(command: string): boolean {
  return scanCommand(command, commandContext(undefined, homedir())).destructive;
}

function expandHome(p: string, home: string): string {
  if (p === "~") return home;
  if (p.startsWith("~/")) return `${home}/${p.slice(2)}`;
  return p.replace(/^\$(?:HOME|\{HOME\})/, () => home);
}

export function isSensitivePath(path: string, cwd?: string, home: string = homedir()): boolean {
  const expanded = expandHome(path, home);
  const full = isAbsolute(expanded) || cwd ? resolve(cwd ?? "/", expanded) : expanded;
  return SYSTEM_PATH.test(full) || KEY_PATH.test(full);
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
  const flags = scanCommand(trimmed, commandContext(cwd, home));
  if (flags.destructive) risks.push("destructive");
  if (flags.network) risks.push("network");
  if (flags.opaque || flags.incomplete) risks.push("opaque");
  if (cwd) {
    const tokens = extractPathTokens(trimmed);
    if (tokens.some((t) => isOutsideRepo(t, cwd, home))) risks.push("outside_repo");
  }
  return normalizeRisks(risks);
}

export function riskForFileChange(files: string[], cwd?: string, home: string = homedir()): Risk[] {
  const risks: Risk[] = ["writes_files"];
  for (const file of files) {
    if (isSensitivePath(file, cwd, home)) risks.push("destructive");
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
    if (looksLikePath(p.resource) && isSensitivePath(p.resource, cwd, home))
      risks.push("destructive");
    if (cwd && looksLikePath(p.resource) && isOutsideRepo(p.resource, cwd, home)) {
      risks.push("outside_repo");
    }
  }
  return normalizeRisks(risks);
}

const MAX_PROSE_CHARS = 5000;
const MAX_PROSE_SCANS = 200;

/** Looks for a risky command inside a sentence, such as "Run `rm -rf dist`?". */
function riskInProse(text: string, cwd?: string, home: string = homedir()): Risk[] {
  const risks: Risk[] = [];
  const prose = text.slice(0, MAX_PROSE_CHARS);
  const programs = [...prose.matchAll(/[^\s`"'(]+/g)].filter(([word]) => isKnownProgram(word));
  for (const match of programs.slice(0, MAX_PROSE_SCANS)) {
    const command = prose.slice(match.index);
    const flags = scanCommand(command, commandContext(cwd, home));
    if (flags.destructive) risks.push("runs_command", "destructive");
    if (flags.network) risks.push("runs_command", "network");
    if (flags.opaque) risks.push("runs_command", "opaque");
  }
  return risks;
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
  if (approval.kind === "confirm") {
    const folder = cwd ?? approval.cwd;
    const found = approval.command
      ? riskForCommand(approval.command, folder)
      : riskInProse(`${approval.message ?? ""}\n${approval.title}`, folder);
    return normalizeRisks([...approval.risk, ...found]);
  }
  return normalizeRisks(approval.risk);
}

export function shellSplit(command: string): string[] {
  return command
    .split(SHELL_OPERATORS)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}
