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
    expect(tokens.color.dark["bg.canvas"]).toBe("#070709");
    expect(tokens.color.dark["bg.surface"]).toBe("#0E0F12");
    expect(tokens.color.dark["accent.pi"]).toBe("#F5B759");
    expect(tokens.color.dark["accent.codex"]).toBe("#5FE3C0");
    expect(tokens.color.dark["accent.claude"]).toBe("#E08A66");
    expect(tokens.color.light["bg.canvas"]).toBe("#F6F6F7");
    expect(tokens.color.light["bg.surface"]).toBe("#FFFFFF");
    expect(tokens.radius).toEqual({ pill: 999, card: 20, cardSmall: 14, sheet: 28, code: 12, input: 18 });
    expect(tokens.space).toEqual([0, 2, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64]);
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
    expect(tokens.typography.body.family).toBeUndefined();
    expect(tokens.motion.spring).toEqual({ damping: 0.86, stiffness: 220, mass: 1 });
    expect(tokens.motion.quick).toEqual({ durationMs: 180, easing: "easeOut" });
    expect(Object.keys(tokens.haptics).length).toBe(8);
    expect(tokens.haptics.allow).toBe("impactMedium");
  });

  test("theme helpers return the requested palette", () => {
    expect(palette("dark")).toBe(tokens.color.dark);
    expect(palette("light")).toBe(tokens.color.light);
    expect(colorFor("dark", "text.primary")).toBe("rgba(255,255,255,0.94)");
    expect(colorFor("light", "primary.bg")).toBe("#111214");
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
