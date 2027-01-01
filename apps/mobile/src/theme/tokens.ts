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
  weight: "400" | "500" | "600" | "700" | "800" | "900";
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
      "bg.canvas": "#080807",
      "bg.surface": "#101010",
      "bg.surface2": "#171715",
      "bg.surface3": "#20201D",
      "border.hairline": "rgba(245,242,232,0.12)",
      "border.strong": "rgba(245,242,232,0.28)",
      "text.primary": "#F5F2E8",
      "text.secondary": "rgba(245,242,232,0.68)",
      "text.tertiary": "rgba(245,242,232,0.42)",
      "text.onPrimary": "#0A0A08",
      "accent.pi": "#F5F2E8",
      "accent.codex": "#A8A69A",
      "accent.claude": "#8A887C",
      "status.running": "#F5F2E8",
      "status.needsYou": "#D8FF3E",
      "status.done": "#D8FF3E",
      "status.error": "#FF5A3C",
      "primary.bg": "#D8FF3E",
      "primary.fg": "#0A0A08",
      "secondary.bg": "#20201D",
      "secondary.fg": "#F5F2E8",
      "danger.bg": "rgba(255,90,60,0.14)",
      "danger.fg": "#FF7A5C",
      "danger.border": "rgba(255,90,60,0.4)",
      "diff.add.bg": "rgba(216,255,62,0.12)",
      "diff.add.fg": "#C9F542",
      "diff.del.bg": "rgba(255,90,60,0.14)",
      "diff.del.fg": "#FF8A70",
      "diff.ctx.fg": "rgba(245,242,232,0.5)",
      scrim: "rgba(0,0,0,0.78)",
      "glass.tint": "rgba(16,16,16,0.94)",
    },
    light: {
      "bg.canvas": "#EBE8DD",
      "bg.surface": "#F7F4E9",
      "bg.surface2": "#E1DDD0",
      "bg.surface3": "#D6D1C2",
      "border.hairline": "rgba(12,12,10,0.14)",
      "border.strong": "rgba(12,12,10,0.32)",
      "text.primary": "#11110E",
      "text.secondary": "rgba(17,17,14,0.68)",
      "text.tertiary": "rgba(17,17,14,0.44)",
      "text.onPrimary": "#F7F4E9",
      "accent.pi": "#11110E",
      "accent.codex": "#55544C",
      "accent.claude": "#858377",
      "status.running": "#11110E",
      "status.needsYou": "#4E6300",
      "status.done": "#3D5A00",
      "status.error": "#C63A1E",
      "primary.bg": "#11110E",
      "primary.fg": "#F7F4E9",
      "secondary.bg": "#D6D1C2",
      "secondary.fg": "#11110E",
      "danger.bg": "rgba(198,58,30,0.10)",
      "danger.fg": "#A92F17",
      "danger.border": "rgba(198,58,30,0.36)",
      "diff.add.bg": "rgba(78,99,0,0.12)",
      "diff.add.fg": "#365000",
      "diff.del.bg": "rgba(198,58,30,0.10)",
      "diff.del.fg": "#9C2A14",
      "diff.ctx.fg": "rgba(17,17,14,0.58)",
      scrim: "rgba(0,0,0,0.45)",
      "glass.tint": "rgba(247,244,233,0.94)",
    },
  },
  space: [0, 2, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64],
  radius: { pill: 2, card: 4, cardSmall: 2, sheet: 6, code: 0, input: 2 },
  typography: {
    largeTitle: { size: 40, line: 42, weight: "800", tracking: -1.4 },
    title2: { size: 22, line: 26, weight: "700", tracking: -0.4 },
    body: { size: 16, line: 23, weight: "400", tracking: 0 },
    bodyStrong: { size: 16, line: 23, weight: "600", tracking: 0 },
    caption: { size: 12.5, line: 16, weight: "500", tracking: 0.1 },
    chip: { size: 11, line: 14, weight: "600", tracking: 0.9, family: "mono" },
    button: { size: 15, line: 20, weight: "700", tracking: 0.2 },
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
