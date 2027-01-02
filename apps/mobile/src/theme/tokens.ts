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
    | "heading"
    | "body"
    | "bodyStrong"
    | "step"
    | "caption"
    | "chip"
    | "button"
    | "code"
    | "codeSmall",
    TypographyRole
  >;
  motion: Record<"spring" | "sheet" | "quick" | "standard", MotionPreset>;
  haptics: Record<
    "send" | "approvalArrive" | "allow" | "deny" | "stop" | "done" | "error" | "pullThreshold",
    string
  >;
}

export const tokens: DesignTokens = {
  color: {
    dark: {
      "bg.canvas": "#1B1C19",
      "bg.surface": "#242521",
      "bg.surface2": "#2C2D28",
      "bg.surface3": "#34352F",
      "border.hairline": "rgba(236,232,220,0.10)",
      "border.strong": "rgba(236,232,220,0.26)",
      "text.primary": "#ECE8DC",
      "text.secondary": "rgba(236,232,220,0.74)",
      "text.tertiary": "rgba(236,232,220,0.60)",
      "text.onPrimary": "#1C1E16",
      "accent.pi": "#E6BCC8",
      "accent.codex": "#C6C2E6",
      "accent.claude": "#EBC0A8",
      "status.running": "#AFCBE6",
      "status.needsYou": "#D8E8A6",
      "status.done": "#B3B1A4",
      "status.error": "#EE9F8E",
      "primary.bg": "#D8E8A6",
      "primary.fg": "#1C1E16",
      "secondary.bg": "#34352F",
      "secondary.fg": "#ECE8DC",
      "danger.bg": "rgba(238,159,142,0.14)",
      "danger.fg": "#F0AA9A",
      "danger.border": "rgba(238,159,142,0.42)",
      "diff.add.bg": "rgba(178,211,163,0.12)",
      "diff.add.fg": "#B2D3A3",
      "diff.del.bg": "rgba(238,159,142,0.12)",
      "diff.del.fg": "#F0AA9A",
      "diff.ctx.fg": "rgba(236,232,220,0.60)",
      scrim: "rgba(14,15,12,0.66)",
      "glass.tint": "rgba(36,37,33,0.94)",
    },
    light: {
      "bg.canvas": "#F1EEE5",
      "bg.surface": "#FBF9F3",
      "bg.surface2": "#EAE6DB",
      "bg.surface3": "#E0DCCF",
      "border.hairline": "rgba(12,12,10,0.14)",
      "border.strong": "rgba(12,12,10,0.32)",
      "text.primary": "#262722",
      "text.secondary": "rgba(38,39,34,0.78)",
      "text.tertiary": "rgba(38,39,34,0.70)",
      "text.onPrimary": "#FBF9F3",
      "accent.pi": "#A4607A",
      "accent.codex": "#6F69A8",
      "accent.claude": "#A5664A",
      "status.running": "#47719A",
      "status.needsYou": "#5B6B2C",
      "status.done": "#55544C",
      "status.error": "#B5513F",
      "primary.bg": "#262722",
      "primary.fg": "#FBF9F3",
      "secondary.bg": "#E0DCCF",
      "secondary.fg": "#262722",
      "danger.bg": "rgba(198,58,30,0.10)",
      "danger.fg": "#9E4232",
      "danger.border": "rgba(198,58,30,0.36)",
      "diff.add.bg": "rgba(63,100,52,0.10)",
      "diff.add.fg": "#3F6434",
      "diff.del.bg": "rgba(198,58,30,0.10)",
      "diff.del.fg": "#9E4232",
      "diff.ctx.fg": "rgba(17,17,14,0.58)",
      scrim: "rgba(0,0,0,0.45)",
      "glass.tint": "rgba(247,244,233,0.94)",
    },
  },
  space: [0, 2, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64],
  radius: { pill: 999, card: 12, cardSmall: 8, sheet: 20, code: 8, input: 24 },
  typography: {
    largeTitle: { size: 36, line: 40, weight: "800", tracking: -1.2 },
    title2: { size: 22, line: 27, weight: "700", tracking: -0.5 },
    heading: { size: 18, line: 24, weight: "700", tracking: -0.3 },
    body: { size: 16, line: 24, weight: "400", tracking: -0.1 },
    bodyStrong: { size: 16, line: 22, weight: "600", tracking: -0.2 },
    step: { size: 15, line: 20, weight: "400", tracking: -0.1 },
    caption: { size: 13.5, line: 18, weight: "400", tracking: 0 },
    chip: { size: 12, line: 16, weight: "500", tracking: 0, family: "mono" },
    button: { size: 16, line: 20, weight: "700", tracking: -0.1 },
    code: { size: 13.5, line: 20, weight: "400", tracking: 0, family: "mono" },
    codeSmall: { size: 12, line: 18, weight: "400", tracking: 0, family: "mono" },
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
