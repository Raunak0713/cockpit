import { describe, expect, test } from "bun:test";
import { agentMeta, statusMeta, typography, withAlpha } from "./colors.ts";

describe("ui colour helpers", () => {
  test("withAlpha converts hex to rgba and clamps alpha", () => {
    expect(withAlpha("#F5B759", 0.16)).toBe("rgba(245,183,89,0.16)");
    expect(withAlpha("#0E0F12", 1.5)).toBe("rgba(14,15,18,1)");
    expect(withAlpha("#FFFFFF", -1)).toBe("rgba(255,255,255,0)");
    expect(withAlpha("rgba(255,255,255,0.94)", 0.14)).toBe("rgba(255,255,255,0.14)");
    expect(withAlpha("rgba(17, 18, 20, 0.62)", 2)).toBe("rgba(17,18,20,1)");
    expect(() => withAlpha("blue", 0.5)).toThrow("withAlpha expects #RRGGBB or rgba(...)");
    expect(() => withAlpha("#FFF", 0.5)).toThrow("withAlpha expects #RRGGBB or rgba(...)");
  });

  test("agent meta covers the three agents with distinct glyphs/accents", () => {
    expect(agentMeta("pi")).toEqual({ glyph: "●", accentKey: "accent.pi", label: "pi" });
    expect(agentMeta("codex")).toEqual({ glyph: "■", accentKey: "accent.codex", label: "Codex" });
    expect(agentMeta("claude")).toEqual({
      glyph: "◆",
      accentKey: "accent.claude",
      label: "Claude",
    });
  });

  test("status meta covers every session status", () => {
    expect(statusMeta("running")).toEqual({
      label: "Running",
      colorKey: "status.running",
      pulse: true,
    });
    expect(statusMeta("needs_you")).toEqual({
      label: "Needs you",
      colorKey: "status.needsYou",
      pulse: false,
    });
    expect(statusMeta("idle").pulse).toBe(false);
    expect(statusMeta("error").colorKey).toBe("status.error");
    expect(statusMeta("connecting").label).toBe("Connecting");
    expect(statusMeta("closed").label).toBe("Closed");
  });

  test("typography helper maps token roles including mono", () => {
    expect(typography("largeTitle")).toEqual({
      fontSize: 40,
      lineHeight: 42,
      fontWeight: "800",
      letterSpacing: -1.4,
      fontFamily: undefined,
    });
    expect(typography("code").fontFamily).toBe("Menlo");
    expect(typography("chip").fontFamily).toBe("Menlo");
    expect(typography("codeSmall").fontSize).toBe(12);
  });
});
