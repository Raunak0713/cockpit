// A pi extension that asks Cockpit before pi runs or changes anything. Spec: PLAN.md M3-02.
// pi loads this file by itself, so it may only import what comes with Node.
import { realpathSync } from "node:fs";
import { dirname, relative, resolve, sep } from "node:path";

/** These only look, so they ask only about private places. */
const LOOKS = new Set(["read", "grep", "find", "ls"]);
/** Cockpit knows what these do, as long as they are pi's own. */
const KNOWN = new Set([...LOOKS, "bash", "powershell", "edit", "write"]);

export const APPROVAL_TITLE = "cockpit:approval:v1";
export const STATUS_KEY = "cockpit-gate";

/** The reason given for a tool that only looks like pi's own. */
export const replacedTool = (name: string) => `Another pi extension replaced "${name}".`;

interface ToolCallEvent {
  toolCallId: string;
  toolName: string;
  input: unknown;
}

interface GateContext {
  hasUI: boolean;
  cwd: string;
  signal: AbortSignal | undefined;
  ui: {
    input: (
      title: string,
      placeholder: string,
      options: { signal: AbortSignal | undefined },
    ) => Promise<string | undefined>;
    setStatus: (key: string, text: string) => void;
  };
}

interface GateHost {
  getAllTools(): Array<{ name: string; sourceInfo: { path: string } }>;
  on(event: "session_start", handler: (event: unknown, ctx: GateContext) => Promise<void>): void;
  on(
    event: "tool_call",
    handler: (event: ToolCallEvent, ctx: GateContext) => Promise<BlockedCall | undefined>,
  ): void;
}

interface BlockedCall {
  block: true;
  reason: string;
}

const PRIVATE_FOLDER = /^\.(ssh|aws|gnupg|kube|docker|cockpit)$/i;
const PRIVATE_FILE =
  /^(\.env(\..+)?|\.netrc|\.npmrc|\.pypirc|\.git-credentials|credentials(\.json)?|auth\.json|id_(rsa|dsa|ecdsa|ed25519).*|.+\.(pem|key|p12|pfx))$/i;
const SAMPLE_FILE = /^\.env\.(example|sample|template)$/i;
/** For file patterns, such as `*.pem`. */
const PRIVATE_PATTERN =
  /\.env|\.pem|\.key|\.p12|\.pfx|id_|credentials|auth\.json|\.(ssh|aws|gnupg)/i;

const isPrivate = (path: string): boolean =>
  path.split(sep).some((name) => {
    return PRIVATE_FOLDER.test(name) || (PRIVATE_FILE.test(name) && !SAMPLE_FILE.test(name));
  });

/** True if a command names something that may hold passwords or keys. */
export const namesSecrets = (command: string): boolean =>
  PRIVATE_PATTERN.test(command) || command.split(/[^\w.@%+-]+/).some(isPrivate);

/** Where the path really leads. The end of it may not exist yet. */
function follow(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    const parent = dirname(path);
    return parent === path ? path : resolve(follow(parent), relative(parent, path));
  }
}

const exists = (path: string): boolean => {
  try {
    return realpathSync(path) !== "";
  } catch {
    return false;
  }
};

/** Why looking there needs a yes, or null if it doesn't. */
export function whyPrivate(input: unknown, cwd: string): string | null {
  const { path, glob } = (input ?? {}) as Record<string, unknown>;
  if (path !== undefined && typeof path !== "string") return "Cockpit can't tell what this reads.";
  // pi reads these in its own way, so spell them the same.
  const wanted = (path ?? "").replace(/[\u00a0\u2000-\u200a\u202f\u205f\u3000]/g, " ");
  const plain = wanted.replace(/^@/, "");
  const full = resolve(cwd, plain);
  // pi tries other spellings of a name that isn't there. One of them could be a link to anywhere.
  const isGuess = /['\s]|[^ -~]/.test(plain) && !exists(full);
  if (/^(~|file:)/i.test(plain) || isGuess) return "This may be outside the project.";
  const real = follow(full);
  const inside = relative(follow(cwd), real);
  if (inside === ".." || inside.startsWith(`..${sep}`)) return "This is outside the project.";
  const fromProject = relative(resolve(cwd), full);
  if (isPrivate(inside) || isPrivate(fromProject)) return "This file may hold passwords or keys.";
  // `find` only lists names, but `grep` shows what is in the files that `glob` picks.
  if (glob !== undefined && PRIVATE_PATTERN.test(String(glob))) {
    return "These files may hold passwords or keys.";
  }
  return null;
}

/** Stops other extensions from changing a call after it was approved. */
function lock(value: unknown): void {
  if (typeof value !== "object" || value === null || Object.isFrozen(value)) return;
  Object.freeze(value);
  for (const child of Object.values(value)) lock(child);
}

/** Anything that is not a clear yes is a no. */
function readAnswer(raw: string | undefined): { allowed: boolean; message: string } {
  let answer: { decision?: unknown; message?: unknown } | null = null;
  try {
    answer = JSON.parse(raw ?? "null");
  } catch {
    answer = null;
  }
  const message = typeof answer?.message === "string" ? answer.message : "";
  return { allowed: answer?.decision === "allow", message: message || "Denied from Cockpit." };
}

export default function cockpitGate(pi: GateHost): void {
  /** Null if the call may go ahead. Empty if it needs a yes for what it is. */
  const whyAsk = ({ toolName, input }: ToolCallEvent, cwd: string): string | null => {
    if (!KNOWN.has(toolName)) return "";
    // Another extension can put its own tool behind a familiar name.
    const tool = pi.getAllTools().find(({ name }) => name === toolName);
    if (tool?.sourceInfo.path !== `builtin:${toolName}`) {
      return replacedTool(toolName);
    }
    return LOOKS.has(toolName) ? whyPrivate(input, cwd) : "";
  };

  pi.on("session_start", async (_event, ctx) => {
    if (ctx.hasUI) ctx.ui.setStatus(STATUS_KEY, "ready");
  });

  pi.on("tool_call", async (event, ctx) => {
    // First of all, so that nothing can change between this look and the call itself.
    lock(event);
    const reason = whyAsk(event, ctx.cwd);
    if (reason === null) return undefined;
    if (!ctx.hasUI) {
      return { block: true, reason: "Cockpit is not connected, so this was blocked." };
    }
    const { toolCallId, toolName, input } = event;
    const why = reason === "" ? {} : { reason };
    const details = JSON.stringify({ toolCallId, toolName, input, cwd: ctx.cwd, ...why });
    // Without the signal, stopping the run would wait for this answer for ever.
    const { signal } = ctx;
    const answer = readAnswer(await ctx.ui.input(APPROVAL_TITLE, details, { signal }));
    return answer.allowed ? undefined : { block: true, reason: answer.message };
  });
}
