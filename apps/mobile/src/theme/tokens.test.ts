import { describe, expect, test } from "bun:test";
import { AGENT_ACCENT, colorFor, palette, STATUS_COLOR, tokens } from "./tokens.ts";

describe("design tokens", () => {
  test("dark and light palettes expose identical key sets", () => {
    const darkKeys = Object.keys(tokens.color.dark).sort();
    const lightKeys = Object.keys(tokens.color.light).sort();
    expect(lightKeys).toEqual(darkKeys);
    expect(darkKeys.length).toBe(31);
  });

  test("core canvas, surface and accent values match the plan", () => {
    expect(tokens.color.dark["bg.canvas"]).toBe("#1B1C19");
    expect(tokens.color.dark["bg.surface"]).toBe("#242521");
    expect(tokens.color.dark["accent.pi"]).toBe("#E6BCC8");
    expect(tokens.color.dark["accent.codex"]).toBe("#C6C2E6");
    expect(tokens.color.dark["accent.claude"]).toBe("#EBC0A8");
    expect(tokens.color.dark["status.needsYou"]).toBe("#D8E8A6");
    expect(tokens.color.light["bg.canvas"]).toBe("#F1EEE5");
    expect(tokens.color.light["bg.surface"]).toBe("#FBF9F3");
    expect(tokens.radius).toEqual({
      pill: 999,
      card: 12,
      cardSmall: 8,
      sheet: 20,
      code: 8,
      input: 24,
    });
    expect(tokens.space).toEqual([0, 2, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64]);
  });

  test("lime is kept for what waits on you and the button that answers it", () => {
    for (const mode of ["dark", "light"] as const) {
      const c = tokens.color[mode];
      const signal = c["status.needsYou"];
      for (const key of ["status.running", "status.done", "status.error", "diff.add.fg"] as const) {
        expect(c[key]).not.toBe(signal);
      }
    }
    expect(tokens.color.dark["primary.bg"]).toBe(tokens.color.dark["status.needsYou"]);
  });

  test("dark colours stay soft: no pure black, no pure white, nothing neon", () => {
    const c = tokens.color.dark;
    const channels = (hex: string) =>
      [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
    expect(Math.min(...channels(c["bg.canvas"]))).toBeGreaterThanOrEqual(0x12);
    expect(Math.max(...channels(c["text.primary"]))).toBeLessThanOrEqual(0xf0);
    for (const key of [
      "accent.pi",
      "accent.codex",
      "accent.claude",
      "status.running",
      "status.needsYou",
      "status.error",
      "diff.add.fg",
      "diff.del.fg",
    ] as const) {
      const rgb = channels(c[key]);
      expect(Math.max(...rgb) - Math.min(...rgb)).toBeLessThanOrEqual(100);
    }
  });

  test("typography, motion and haptics roles are complete", () => {
    const roles = [
      "largeTitle",
      "title2",
      "body",
      "bodyStrong",
      "caption",
      "chip",
      "button",
      "code",
      "codeSmall",
    ] as const;
    for (const role of roles) {
      const t = tokens.typography[role];
      expect(t.size).toBeGreaterThan(0);
      expect(t.line).toBeGreaterThanOrEqual(t.size);
      expect(t.weight.length).toBe(3);
      expect(typeof t.tracking).toBe("number");
    }
    expect(tokens.typography.code.family).toBe("mono");
    expect(tokens.typography.chip.family).toBe("mono");
    expect(tokens.typography.body.family).toBeUndefined();
    expect(tokens.motion.spring).toEqual({ damping: 0.86, stiffness: 220, mass: 1 });
    expect(tokens.motion.quick).toEqual({ durationMs: 180, easing: "easeOut" });
    expect(Object.keys(tokens.haptics).length).toBe(8);
    expect(tokens.haptics.allow).toBe("impactMedium");
  });

  test("theme helpers return the requested palette", () => {
    expect(palette("dark")).toBe(tokens.color.dark);
    expect(palette("light")).toBe(tokens.color.light);
    expect(colorFor("dark", "text.primary")).toBe("#ECE8DC");
    expect(colorFor("light", "primary.bg")).toBe("#262722");
  });

  test("agent accent and status colour maps are exhaustive", () => {
    expect(AGENT_ACCENT).toEqual({
      pi: "accent.pi",
      codex: "accent.codex",
      claude: "accent.claude",
    });
    expect(Object.keys(STATUS_COLOR).sort()).toEqual(
      ["closed", "connecting", "error", "idle", "needs_you", "running"].sort(),
    );
    for (const key of Object.values(STATUS_COLOR)) {
      expect(typeof tokens.color.dark[key]).toBe("string");
      expect(typeof tokens.color.light[key]).toBe("string");
    }
  });
});
