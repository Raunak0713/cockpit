// Turns a question from pi into an approval, and the answer back into what pi expects.
// Whatever can't be shown in full is marked as opaque. Spec: PLAN.md M3-02 and M3-04.
import { readFileSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type Approval,
  isRecord,
  newApprovalId,
  type ResolveApprovalInput,
} from "@cockpit/protocol";
import { APPROVAL_TITLE, replacedTool } from "../../extensions/cockpit-gate.ts";
import { type FileDiff, type FilePatch, makePatch, readPatch } from "../util/diff.ts";
import { describeTool, showPath } from "./pi-map.ts";

type Json = Record<string, unknown>;
type Shown = Pick<Approval, "kind" | "title"> & Partial<Approval>;

export interface PiQuestion {
  /** pi's own id for it. */
  id: string;
  approval: Approval;
  /** Set if the gate asks, and not some other extension. */
  callId?: string;
  /** What a yes would change. */
  files: FileDiff[];
}

/** Bigger files are not compared. */
const MAX_FILE = 1_000_000;
const MAX_DIFF = 100_000;
const SPACES = /[\u00a0\u2000-\u200a\u202f\u205f\u3000]/g;

const isText = (value: unknown): value is string => typeof value === "string";
const hasOnly = (input: Json, ...known: string[]) =>
  Object.keys(input).every((key) => known.includes(key));
const unify = (text: string) => text.replace(/^\ufeff/, "").replace(/\r\n?/g, "\n");

/** Reads a path the way pi does. */
function fullPath(path: string, cwd: string): string {
  const plain = path.replace(SPACES, " ").replace(/^@/, "");
  if (plain === "~" || plain.startsWith("~/")) return join(homedir(), plain.slice(1));
  return resolve(cwd, plain.startsWith("file://") ? fileURLToPath(plain) : plain);
}

/** Where the path really leads. The end of it may not exist yet. */
function follow(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    const parent = dirname(path);
    return parent === path ? path : join(follow(parent), relative(parent, path));
  }
}

const realPath = (path: string, cwd: string) => showPath(follow(fullPath(path, cwd)), follow(cwd));

/** Empty for a new file, and null if it can't be shown. */
function contentOf(path: string): string | null {
  try {
    const stats = statSync(path, { throwIfNoEntry: false });
    if (!stats) return "";
    if (!stats.isFile() || stats.size > MAX_FILE) return null;
    const text = readFileSync(path, "utf8");
    return text.includes("\0") ? null : unify(text);
  } catch {
    return null;
  }
}

interface Edit {
  oldText: string;
  newText: string;
}

const isEdit = (value: unknown): value is Edit & Json =>
  isRecord(value) &&
  isText(value.oldText) &&
  isText(value.newText) &&
  hasOnly(value, "oldText", "newText");

/** Null if pi would not find each text exactly once, or would have to guess. */
function applyEdits(content: string, edits: Edit[]): string | null {
  const places = edits
    .map(({ oldText, newText }) => {
      const old = unify(oldText);
      const at = old === "" ? -1 : content.indexOf(old);
      const isOnly = at !== -1 && content.indexOf(old, at + 1) === -1;
      return { at: isOnly ? at : -1, end: at + old.length, newText: unify(newText) };
    })
    .sort((a, b) => a.at - b.at);
  let result = "";
  let done = 0;
  for (const { at, end, newText } of places) {
    if (at < done) return null;
    result += content.slice(done, at) + newText;
    done = end;
  }
  return result + content.slice(done);
}

interface Change {
  patch: FilePatch;
  note?: string;
}

/** Null if the input isn't one that we know how to show. */
function readChange(toolName: string, input: Json, cwd: string): Change | null {
  const { path, content, edits } = input;
  if (!isText(path)) return null;
  const shown = realPath(path, cwd);
  const before = contentOf(fullPath(path, cwd));
  if (toolName === "write") {
    if (!isText(content) || !hasOnly(input, "path", "content")) return null;
    const patch = makePatch(shown, before ?? "", unify(content));
    const note = "This replaces a file that Cockpit can't show.";
    return before === null ? { patch, note } : { patch };
  }
  if (!Array.isArray(edits) || edits.length === 0 || !edits.every(isEdit)) return null;
  if (!hasOnly(input, "path", "edits")) return null;
  const after = before === null ? null : applyEdits(before, edits);
  if (before !== null && after !== null) return { patch: makePatch(shown, before, after) };
  const all = (key: keyof Edit) => edits.map((edit) => `${unify(edit[key])}\n`).join("");
  return {
    patch: makePatch(shown, all("oldText"), all("newText")),
    note: "Cockpit could not find this exact place in the file, so the line numbers are not real.",
  };
}

function askChange(title: string, { patch, note }: Change): Shown {
  const isLong = patch.diff.length > MAX_DIFF;
  const diff = isLong
    ? patch.diff.slice(0, patch.diff.lastIndexOf("\n", MAX_DIFF) + 1)
    : patch.diff;
  const notes = [note, isLong ? "This change is very long, so you only see the start of it." : ""];
  const message = notes.filter(Boolean).join(" ");
  return {
    ...{ kind: "file_change", title, files: [{ ...patch, diff }] },
    ...(message ? { message, risk: ["opaque"] } : {}),
  };
}

/** Everything about a call that we don't know. */
function askUnknown(toolName: string, input: unknown): Shown {
  const entries = isRecord(input) ? Object.entries(input) : [];
  const [only] = entries;
  // A script is easier to read with real line breaks.
  const isScript = entries.length === 1 && isText(only?.[1]);
  const command = isScript ? `${only?.[0]}: ${only?.[1]}` : JSON.stringify(input, null, 2);
  return { kind: "confirm", title: `Use ${toolName}`, command: command ?? "", risk: ["opaque"] };
}

function askTool(toolName: string, input: unknown, cwd: string, reason: string): Shown {
  const unknown = () => askUnknown(toolName, input);
  if (!isRecord(input) || reason === replacedTool(toolName)) return unknown();
  switch (toolName) {
    case "bash":
    case "powershell": {
      const { command } = input;
      if (!isText(command) || !hasOnly(input, "command", "timeout")) return unknown();
      return { kind: "command", title: "Run a command", command };
    }
    case "edit":
    case "write": {
      const change = readChange(toolName, input, cwd);
      if (!change) return unknown();
      return askChange(`${toolName === "edit" ? "Edit" : "Write"} ${change.patch.path}`, change);
    }
    case "read":
    case "grep":
    case "find":
    case "ls": {
      const { path = ".", glob } = input;
      if (!isText(path)) return unknown();
      const { title } = describeTool("", toolName, input, cwd);
      const detail = glob === undefined ? {} : { detail: `Only files like ${String(glob)}` };
      const resource = realPath(path, cwd);
      return { kind: "permissions", title, permissions: [{ resource, access: "read", ...detail }] };
    }
    default:
      return unknown();
  }
}

/** A question of some other extension. */
function askPerson(record: Json): Shown | null {
  const title = isText(record.title) && record.title.trim() ? record.title : "pi has a question";
  const timeout = typeof record.timeout === "number" ? { timeoutMs: record.timeout } : {};
  switch (record.method) {
    case "select": {
      const options = Array.isArray(record.options) ? record.options.filter(isText) : [];
      return { kind: "select", title, options, ...timeout };
    }
    case "confirm":
      return { kind: "confirm", title, message: String(record.message ?? ""), ...timeout };
    case "input": {
      const hint = isText(record.placeholder) ? { placeholder: record.placeholder } : {};
      return { kind: "input", title, ...hint, ...timeout };
    }
    case "editor": {
      const prefill = isText(record.prefill) ? { prefill: record.prefill } : {};
      return { kind: "editor", title, ...prefill, ...timeout };
    }
    default:
      return null;
  }
}

/** True if pi waits for an answer to this. */
export const isQuestion = (record: Json): boolean =>
  record.type === "extension_ui_request" &&
  ["select", "confirm", "input", "editor"].includes(String(record.method));

function readDetails(placeholder: unknown): Json | null {
  try {
    const details: unknown = JSON.parse(String(placeholder));
    return isRecord(details) ? details : null;
  } catch {
    return null;
  }
}

/** Null if it can't be shown. The only safe answer is no then. */
export function readQuestion(record: Json, sessionId: string, folder: string): PiQuestion | null {
  const { id, method, title } = record;
  if (!isText(id)) return null;
  const isGate = method === "input" && title === APPROVAL_TITLE;
  const details = isGate ? readDetails(record.placeholder) : {};
  if (!details) return null;
  const { toolCallId, toolName, input, reason = "", cwd = folder } = details;
  if (!isText(reason) || !isText(cwd)) return null;
  if (isGate && (!isText(toolCallId) || !isText(toolName))) return null;
  const shown = isGate ? askTool(String(toolName), input, cwd, reason) : askPerson(record);
  if (!shown) return null;
  const approval: Approval = {
    ...{ id: newApprovalId(), sessionId, agent: "pi", createdAt: Date.now() },
    ...{ status: "pending", risk: [], allowAlways: false, cwd },
    ...(reason ? { reason } : {}),
    ...shown,
  };
  const files = (shown.files ?? []).flatMap(({ diff = "" }) => readPatch(diff));
  return { id, approval, files, ...(isGate ? { callId: String(toolCallId) } : {}) };
}

/** What pi gets when nobody can or may say yes. */
export const refusal = (id: string): Json => ({
  ...{ type: "extension_ui_response", id, cancelled: true },
});

export const isYes = ({ decision }: ResolveApprovalInput): boolean =>
  decision === "allow_once" || decision === "allow_always";

export function answerFor(
  { id, approval, callId }: PiQuestion,
  answer: ResolveApprovalInput,
): Json {
  const reply = { type: "extension_ui_response", id };
  if (callId !== undefined) {
    const { message } = answer;
    const no = { decision: "deny", ...(message ? { message } : {}) };
    return { ...reply, value: JSON.stringify(isYes(answer) ? { decision: "allow" } : no) };
  }
  if (!isYes(answer)) return refusal(id);
  return approval.kind === "confirm"
    ? { ...reply, confirmed: true }
    : { ...reply, value: answer.value ?? "" };
}
