import type { Approval } from "@cockpit/protocol";

export type Risk = Approval["risk"][number];

/** Most serious first, so the line you read first is the one that matters. */
const RISK_ORDER: Risk[] = [
  "destructive",
  "opaque",
  "outside_repo",
  "network",
  "writes_files",
  "runs_command",
];

export function sortedRisks(approval: Pick<Approval, "risk" | "destructive">): Risk[] {
  const risks = new Set(approval.risk);
  if (approval.destructive) risks.add("destructive");
  return RISK_ORDER.filter((risk) => risks.has(risk));
}

export function isHighRisk(approval: Pick<Approval, "risk" | "destructive">): boolean {
  const risks = sortedRisks(approval);
  return risks.includes("destructive") || risks.includes("opaque");
}
