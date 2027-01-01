// Cockpit design tokens. Source of truth: docs/COCKPIT_PLAN.md Appendix I.
export type ThemeMode = "dark" | "light";

export interface ColorTokens {
  "bg.canvas": string;
  "bg.surface": string;
  "bg.surface2": string;
  "bg.surface3": string;
  "border.hairline": string;
  "border.strong": string;
  "text.primary": string;
  "text.secondary": string;
  "text.tertiary": string;
  "text.onPrimary": string;
  "accent.pi": string;
  "accent.codex": string;
  "accent.claude": string;
  "status.running": string;
  "status.needsYou": string;
  "status.done": string;
  "status.error": string;
  "primary.bg": string;
  "primary.fg": string;
  "secondary.bg": string;
  "secondary.fg": string;
  "danger.bg": string;
  "danger.fg": string;
  "danger.border": string;
  "diff.add.bg": string;
  "diff.add.fg": string;
  "diff.del.bg": string;
  "diff.del.fg": string;
  "diff.ctx.fg": string;
  scrim: string;
  "glass.tint": string;
}

export interface TypographyRole {
  size: number;
  line: number;
  weight: "400" | "500" | "600" | "700";
  tracking: number;
  family?: "mono";
}

export interface MotionPreset {
  damping?: number;
  stiffness?: number;
  mass?: number;
  durationMs?: number;
  easing?: string;
}

export interface DesignTokens {
  color: Record<ThemeMode, ColorTokens>;
  space: number[];
  radius: Record<"pill" | "card" | "cardSmall" | "sheet" | "code" | "input", number>;
  typography: Record<
    | "largeTitle"
    | "title2"
    | "body"
    | "bodyStrong"
    | "caption"
    | "chip"
    | "button"
    | "code"
    | "codeSmall",
    TypographyRole
  >;
  motion: Record<"spring" | "sheet" | "quick" | "standard", MotionPreset>;
  haptics: Record<
    | "send"
    | "approvalArrive"
    | "allow"
    | "deny"
    | "stop"
    | "done"
    | "error"
    | "pullThreshold",
    string
  >;
}

export const tokens: DesignTokens = {
  color: {
    dark: {
      "bg.canvas": "#070709",
      "bg.surface": "#0E0F12",
      "bg.surface2": "#15171C",
      "bg.surface3": "#1C1F26",
      "border.hairline": "rgba(255,255,255,0.08)",
      "border.strong": "rgba(255,255,255,0.16)",
      "text.primary": "rgba(255,255,255,0.94)",
      "text.secondary": "rgba(255,255,255,0.62)",
      "text.tertiary": "rgba(255,255,255,0.38)",
      "text.onPrimary": "#0A0A0B",
      "accent.pi": "#F5B759",
      "accent.codex": "#5FE3C0",
      "accent.claude": "#E08A66",
      "status.running": "#7C8CFF",
      "status.needsYou": "#FFC53D",
      "status.done": "#54D68A",
      "status.error": "#FF6B6B",
      "primary.bg": "#FFFFFF",
      "primary.fg": "#0A0A0B",
      "secondary.bg": "#1C1F26",
      "secondary.fg": "rgba(255,255,255,0.92)",
      "danger.bg": "rgba(255,107,107,0.12)",
      "danger.fg": "#FF8A8A",
      "danger.border": "rgba(255,107,107,0.35)",
      "diff.add.bg": "rgba(84,214,138,0.14)",
      "diff.add.fg": "#8FF0B4",
      "diff.del.bg": "rgba(255,107,107,0.14)",
      "diff.del.fg": "#FFA3A3",
      "diff.ctx.fg": "rgba(255,255,255,0.55)",
      scrim: "rgba(0,0,0,0.55)",
      "glass.tint": "rgba(14,15,18,0.72)",
    },
    light: {
      "bg.canvas": "#F6F6F7",
      "bg.surface": "#FFFFFF",
      "bg.surface2": "#F0F0F2",
      "bg.surface3": "#E8E8EB",
      "border.hairline": "rgba(0,0,0,0.08)",
      "border.strong": "rgba(0,0,0,0.16)",
      "text.primary": "rgba(17,18,20,0.95)",
      "text.secondary": "rgba(17,18,20,0.62)",
      "text.tertiary": "rgba(17,18,20,0.40)",
      "text.onPrimary": "#FFFFFF",
      "accent.pi": "#B8791A",
      "accent.codex": "#0E8F76",
      "accent.claude": "#B85C38",
      "status.running": "#5B6BE8",
      "status.needsYou": "#B07A00",
      "status.done": "#1F9D5C",
      "status.error": "#D64545",
      "primary.bg": "#111214",
      "primary.fg": "#FFFFFF",
      "secondary.bg": "#ECECEF",
      "secondary.fg": "#111214",
      "danger.bg": "rgba(214,69,69,0.10)",
      "danger.fg": "#B93A3A",
      "danger.border": "rgba(214,69,69,0.30)",
      "diff.add.bg": "rgba(31,157,92,0.12)",
      "diff.add.fg": "#1B7A49",
      "diff.del.bg": "rgba(214,69,69,0.10)",
      "diff.del.fg": "#B93A3A",
      "diff.ctx.fg": "rgba(17,18,20,0.55)",
      scrim: "rgba(0,0,0,0.35)",
      "glass.tint": "rgba(255,255,255,0.72)",
    },
  },
  space: [0, 2, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64],
  radius: { pill: 999, card: 20, cardSmall: 14, sheet: 28, code: 12, input: 18 },
  typography: {
    largeTitle: { size: 30, line: 34, weight: "700", tracking: -0.4 },
    title2: { size: 20, line: 24, weight: "600", tracking: -0.2 },
    body: { size: 16, line: 23, weight: "400", tracking: -0.1 },
    bodyStrong: { size: 16, line: 23, weight: "600", tracking: -0.1 },
    caption: { size: 12.5, line: 16, weight: "500", tracking: 0.1 },
    chip: { size: 12, line: 14, weight: "600", tracking: 0.2 },
    button: { size: 16, line: 20, weight: "600", tracking: 0 },
    code: { size: 13, line: 19, weight: "400", tracking: 0, family: "mono" },
    codeSmall: { size: 12, line: 17, weight: "400", tracking: 0, family: "mono" },
  },
  motion: {
    spring: { damping: 0.86, stiffness: 220, mass: 1 },
    sheet: { damping: 0.88, stiffness: 240, mass: 1 },
    quick: { durationMs: 180, easing: "easeOut" },
    standard: { durationMs: 240, easing: "easeOut" },
  },
  haptics: {
    send: "selection",
    approvalArrive: "notificationWarning",
    allow: "impactMedium",
    deny: "impactLight",
    stop: "impactHeavy",
    done: "notificationSuccess",
    error: "notificationError",
    pullThreshold: "impactLight",
  },
};

export function palette(mode: ThemeMode): ColorTokens {
  return tokens.color[mode];
}

export function colorFor(mode: ThemeMode, key: keyof ColorTokens): string {
  return tokens.color[mode][key];
}

export const AGENT_ACCENT: Record<"pi" | "codex" | "claude", keyof ColorTokens> = {
  pi: "accent.pi",
  codex: "accent.codex",
  claude: "accent.claude",
};

export const STATUS_COLOR: Record<
  "connecting" | "idle" | "running" | "needs_you" | "error" | "closed",
  keyof ColorTokens
> = {
  connecting: "status.running",
  idle: "text.tertiary",
  running: "status.running",
  needs_you: "status.needsYou",
  error: "status.error",
  closed: "text.tertiary",
};
