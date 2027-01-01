// A pi extension that asks Cockpit before pi runs or changes anything. Spec: PLAN.md M3-02.
// Early version, used so far only to record approvals (M0-07).

const AUTO_ALLOW = new Set(["read", "grep", "find", "ls"]);

export const APPROVAL_TITLE = "cockpit:approval:v1";
export const STATUS_KEY = "cockpit-gate";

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
  pi.on("session_start", async (_event, ctx) => {
    if (ctx.hasUI) ctx.ui.setStatus(STATUS_KEY, "ready");
  });

  pi.on("tool_call", async (event, ctx) => {
    if (AUTO_ALLOW.has(event.toolName)) return undefined;
    if (!ctx.hasUI) {
      return { block: true, reason: "Cockpit is not connected, so this was blocked." };
    }
    lock(event);
    const { toolCallId, toolName, input } = event;
    const details = JSON.stringify({ toolCallId, toolName, input, cwd: ctx.cwd });
    // Without the signal, stopping the run would wait for this answer for ever.
    const { signal } = ctx;
    const answer = readAnswer(await ctx.ui.input(APPROVAL_TITLE, details, { signal }));
    return answer.allowed ? undefined : { block: true, reason: answer.message };
  });
}
