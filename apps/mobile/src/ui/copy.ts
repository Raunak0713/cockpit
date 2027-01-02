import type { AgentKind, Approval, Session, TimelineItem } from "@cockpit/protocol";
import type { ConnectionStatus } from "../net/socket.ts";
import type { OutMessage } from "../state/outbox.ts";
import { isHighRisk, type Risk, sortedRisks } from "../state/risk.ts";
import { agentMeta } from "./colors.ts";

/** A stray tap must not approve something, so Allow ignores taps this long after the sheet opens. */
export const ALLOW_GUARD_MS = 600;
/** How long Allow has to be held for a high-risk request. */
export const HOLD_TO_ALLOW_MS = 900;

export interface Headline {
  title: string;
  detail: string;
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** The top of the inbox answers one question: does anything need me? */
export function inboxHeadline(counts: {
  needsYou: number;
  running: number;
  agentsReady: number;
}): Headline {
  const { needsYou, running, agentsReady } = counts;
  const agents = agentsReady === 0 ? "No agents ready" : `${plural(agentsReady, "agent")} ready`;
  if (needsYou > 0) {
    return {
      title: `${needsYou} waiting on you`,
      detail: running > 0 ? `${running} still running · ${agents}` : agents,
    };
  }
  if (running > 0) return { title: `${running} running`, detail: `Nothing needs you · ${agents}` };
  return { title: "All quiet", detail: `Nothing needs you · ${agents}` };
}

export function connectionText(status: ConnectionStatus, hasLoaded: boolean): string {
  switch (status) {
    case "live":
      return hasLoaded ? "Live" : "Loading";
    case "connecting":
      return "Connecting";
    case "reconnecting":
      return "Reconnecting";
    case "offline":
      return "Offline";
    case "unpaired":
      return "Not paired";
  }
}

/** Like the headline, but never presents old or missing news as the truth. */
export function inboxTop(
  link: { status: ConnectionStatus; hasLoaded: boolean; macName: string },
  counts: Parameters<typeof inboxHeadline>[0],
): Headline {
  const { status, hasLoaded, macName } = link;
  if (status === "offline") {
    const detail = hasLoaded ? "This is what it said last" : `${macName} is silent`;
    return { title: "Can't reach your Mac", detail };
  }
  if (hasLoaded) {
    const { title, detail } = inboxHeadline(counts);
    return { title, detail: status === "live" ? detail : "From before the connection was lost" };
  }
  return { title: "Connecting", detail: `Looking for ${macName}` };
}

export { isHighRisk, type Risk, sortedRisks };

const RISK_TEXT: Record<Risk, string> = {
  runs_command: "Runs a command on your Mac",
  writes_files: "Changes files in the repo",
  network: "Uses the network",
  destructive: "Can delete or overwrite work",
  outside_repo: "Reaches outside the repo",
  opaque: "Cockpit can't tell what this does",
};

export function riskText(risk: Risk): string {
  return RISK_TEXT[risk];
}

/** Some requests ask for a choice or a text, so a plain yes doesn't answer them. */
export function needsValue({ kind }: Pick<Approval, "kind">): boolean {
  return ["select", "input", "editor", "question"].includes(kind);
}

/** The button that opens a request which can't be answered with one tap. */
export function openLabel(approval: Pick<Approval, "kind" | "risk" | "destructive">): string {
  return needsValue(approval) && !isHighRisk(approval) ? "Answer" : "Review first";
}

/** What became of a request that can't be answered any more. */
export function outcomeText(
  approval: Pick<Approval, "kind" | "status" | "resolution"> | undefined,
): string {
  if (approval?.status === "expired") return "The time to answer has passed";
  if (approval?.status === "cancelled") return "The agent no longer needs an answer";
  if (approval?.status !== "resolved") return "This request is no longer waiting";
  const isAllowed = approval.resolution?.decision.startsWith("allow") === true;
  if (needsValue(approval)) return isAllowed ? "This was answered" : "This was not answered";
  return isAllowed ? "This was allowed" : "This was denied";
}

export function canAlwaysAllow(
  approval: Pick<Approval, "risk" | "destructive" | "allowAlways">,
): boolean {
  return approval.allowAlways === true && !isHighRisk(approval);
}

export function allowIsReady(openedAt: number, now: number): boolean {
  return now - openedAt >= ALLOW_GUARD_MS;
}

const ASK_TEXT: Partial<Record<Approval["kind"], string>> = {
  command: "wants to run a command",
  file_change: "wants to change files",
  permissions: "wants more access",
};

export function askText(approval: Pick<Approval, "agent" | "kind">): string {
  return `${agentMeta(approval.agent).label} ${ASK_TEXT[approval.kind] ?? "has a question"}`;
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.max(0, Math.round(ms))}ms`;
  const seconds = ms / 1000;
  if (seconds < 10) return `${Number(seconds.toFixed(1))}s`;
  const whole = Math.round(seconds);
  if (whole < 60) return `${whole}s`;
  return `${Math.floor(whole / 60)}m ${whole % 60}s`;
}

/** The second line of a session row: where it is, then what it is doing. */
export function sessionLine(
  session: Pick<Session, "repo" | "lastLine" | "error" | "pendingApprovalId">,
): string {
  const doing = session.pendingApprovalId
    ? "Waiting for your answer"
    : (session.error ?? session.lastLine ?? "No activity yet");
  return session.repo ? `${session.repo.name} · ${doing}` : doing;
}

/** Where a chat works. Its model is shown where it can be changed. */
export function chatContext({ title, repo, cwd, contextPct }: Session): string {
  const folder = repo?.name ?? cwd.split("/").findLast(Boolean) ?? cwd;
  return [
    // An empty chat is named after its folder already.
    folder === title ? undefined : folder,
    repo?.branch,
    typeof contextPct === "number" ? `${Math.round(contextPct)}% context` : undefined,
  ]
    .filter((part) => part !== undefined)
    .join(" · ");
}

export interface ToolSummary {
  title: string;
  detail?: string;
  /** Right edge: that it failed, or how long it took if it took long. */
  meta: string;
  failed: boolean;
  /** It ran to its end and worked. */
  done: boolean;
}

const OUTCOME_TEXT = { denied: "Denied", stopped: "Stopped" } as const;

function changeTitle(diff: TimelineItem["diff"]): string {
  const [first, ...others] = diff?.files ?? [];
  if (!first) return "Tool call";
  if (others.length > 0) return `Changed ${others.length + 1} files`;
  return `Changed ${first.path.slice(first.path.lastIndexOf("/") + 1)}`;
}

export function toolSummary(item: TimelineItem): ToolSummary {
  const { outcome, isError } = item.tool ?? {};
  const failed = !outcome && (item.status === "error" || isError === true);
  const isBusy = item.status === "streaming";
  // Below a second it says nothing that helps.
  const time = (item.durationMs ?? 0) >= 1000 ? formatDuration(item.durationMs ?? 0) : "";
  return {
    title: item.tool?.title ?? changeTitle(item.diff),
    // The file list below a diff already says what the subtitle would.
    detail: item.diff ? undefined : item.tool?.subtitle,
    meta: outcome ? OUTCOME_TEXT[outcome] : failed ? "Failed" : isBusy ? "" : time,
    failed,
    done: !outcome && !failed && !isBusy,
  };
}

/** How a message is doing that the agent hasn't started on. */
export function outboxText({
  state,
  disposition,
  problem = "Something went wrong.",
}: Pick<OutMessage, "state" | "disposition" | "problem">): string {
  switch (state) {
    case "sending":
      return "Sending…";
    case "waiting":
      return "Will be sent when your Mac is back";
    case "sent":
      return disposition === "follow_up" ? "Comes after this run" : "The agent reads this next";
    default:
      return problem;
  }
}

export function startLabel(agent: AgentKind, repo: string): string {
  return `Start ${agentMeta(agent).label} in ${repo}`;
}

/** A run that simply ended needs no line of its own: the agent's last message says enough. */
export const isShown = ({ kind, text = "Done", notice }: TimelineItem): boolean =>
  kind !== "turn_summary" || notice !== undefined || text !== "Done";

/** A level is called what the agent calls it. */
export const levelName = (level: string): string =>
  `${level.charAt(0).toUpperCase()}${level.slice(1)}`;

/** How much the model of a chat thinks. Without thinking there is no effort to speak of. */
export const effortOf = ({ thinking }: Session): string | undefined =>
  thinking && thinking !== "off" ? levelName(thinking) : undefined;

/** Without a note at the end, such as "(Free)". */
export const shortModel = (name: string): string => name.replace(/\s*\([^()]*\)$/, "") || name;

/** What deleting a chat does, and what it leaves alone. */
export function deleteText({ title, agent, cwd, status }: Session): string {
  const { label } = agentMeta(agent);
  const isBusy = status === "running" || status === "needs_you";
  const folder = cwd.slice(cwd.lastIndexOf("/") + 1) || cwd;
  return [
    `"${title || "Untitled session"}" will be deleted for good, here and on your Mac.`,
    isBusy ? `${label} is still working on it and will be stopped.` : "",
    `Files in ${folder} stay as they are.`,
  ]
    .filter(Boolean)
    .join(" ");
}
