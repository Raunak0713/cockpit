import type { AgentKind, SessionStatus } from "@cockpit/protocol";
import { tokens, type ColorTokens } from "../theme/tokens.ts";

export function withAlpha(color: string, alpha: number): string {
  const clamped = Math.max(0, Math.min(1, alpha));
  const trimmed = color.trim();
  const hex = /^#([0-9a-fA-F]{6})$/.exec(trimmed);
  if (hex?.[1]) {
    const value = hex[1];
    const r = Number.parseInt(value.slice(0, 2), 16);
    const g = Number.parseInt(value.slice(2, 4), 16);
    const b = Number.parseInt(value.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${clamped})`;
  }
  const rgba = /^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*[0-9.]+\s*\)$/.exec(trimmed);
  if (rgba?.[1] && rgba[2] && rgba[3]) {
    return `rgba(${Number.parseInt(rgba[1], 10)},${Number.parseInt(rgba[2], 10)},${Number.parseInt(rgba[3], 10)},${clamped})`;
  }
  throw new Error(`withAlpha expects #RRGGBB or rgba(...), got ${color}`);
}

export interface AgentMeta {
  glyph: string;
  accentKey: keyof ColorTokens;
  label: string;
}

const AGENT_META: Record<AgentKind, AgentMeta> = {
  pi: { glyph: "π", accentKey: "accent.pi", label: "pi" },
  codex: { glyph: "C", accentKey: "accent.codex", label: "Codex" },
  claude: { glyph: "✦", accentKey: "accent.claude", label: "Claude" },
};

export function agentMeta(agent: AgentKind): AgentMeta {
  return AGENT_META[agent];
}

export interface StatusMeta {
  label: string;
  colorKey: keyof ColorTokens;
  pulse: boolean;
}

const STATUS_META: Record<SessionStatus, StatusMeta> = {
  connecting: { label: "Connecting", colorKey: "status.running", pulse: true },
  idle: { label: "Idle", colorKey: "text.tertiary", pulse: false },
  running: { label: "Running", colorKey: "status.running", pulse: true },
  needs_you: { label: "Needs you", colorKey: "status.needsYou", pulse: false },
  error: { label: "Error", colorKey: "status.error", pulse: false },
  closed: { label: "Closed", colorKey: "text.tertiary", pulse: false },
};

export function statusMeta(status: SessionStatus): StatusMeta {
  return STATUS_META[status];
}

export function typography(role: keyof typeof tokens.typography) {
  const t = tokens.typography[role];
  return {
    fontSize: t.size,
    lineHeight: t.line,
    fontWeight: t.weight,
    letterSpacing: t.tracking,
    fontFamily: t.family === "mono" ? "Menlo" : undefined,
  } as const;
}
