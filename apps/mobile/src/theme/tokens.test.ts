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
    expect(tokens.color.dark["bg.canvas"]).toBe("#080807");
    expect(tokens.color.dark["bg.surface"]).toBe("#101010");
    expect(tokens.color.dark["accent.pi"]).toBe("#F5F2E8");
    expect(tokens.color.dark["accent.codex"]).toBe("#A8A69A");
    expect(tokens.color.dark["accent.claude"]).toBe("#8A887C");
    expect(tokens.color.dark["status.needsYou"]).toBe("#D8FF3E");
    expect(tokens.color.light["bg.canvas"]).toBe("#EBE8DD");
    expect(tokens.color.light["bg.surface"]).toBe("#F7F4E9");
    expect(tokens.radius).toEqual({ pill: 2, card: 4, cardSmall: 2, sheet: 6, code: 0, input: 2 });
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
    expect(colorFor("dark", "text.primary")).toBe("#F5F2E8");
    expect(colorFor("light", "primary.bg")).toBe("#11110E");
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
