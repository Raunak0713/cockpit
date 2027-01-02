import { describe, expect, test } from "bun:test";
import { blendOver, contrastRatio, parseColor, relativeLuminance } from "./contrast.ts";
import { type ColorTokens, tokens } from "./tokens.ts";

function over(fg: string, bg: string): string {
  const blended = blendOver(parseColor(fg), parseColor(bg));
  const hex = [blended.r, blended.g, blended.b]
    .map((v) => Math.round(v).toString(16).padStart(2, "0"))
    .join("");
  return `#${hex}`;
}

describe("contrast utilities", () => {
  test("parseColor supports hex and rgba, rejects garbage", () => {
    expect(parseColor("#FFFFFF")).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseColor("#0A0A0B")).toEqual({ r: 10, g: 10, b: 11, a: 1 });
    expect(parseColor("rgba(0,0,0,0.5)")).toEqual({ r: 0, g: 0, b: 0, a: 0.5 });
    expect(() => parseColor("blue")).toThrow("unsupported color");
    expect(() => parseColor("#FFF")).toThrow("unsupported color");
  });

  test("blendOver composites translucent colours", () => {
    const blended = blendOver(parseColor("rgba(255,255,255,0.5)"), parseColor("#000000"));
    expect(Math.round(blended.r)).toBe(128);
    expect(blended.a).toBe(1);
  });

  test("relativeLuminance and contrastRatio match known values", () => {
    expect(relativeLuminance(parseColor("#000000"))).toBe(0);
    expect(relativeLuminance(parseColor("#FFFFFF"))).toBeCloseTo(1, 5);
    expect(contrastRatio("#FFFFFF", "#000000")).toBeCloseTo(21, 0);
    expect(contrastRatio("#777777", "#777777")).toBeCloseTo(1, 5);
  });
});

describe("design token contrast floors", () => {
  const textPairs: Array<[keyof ColorTokens, keyof ColorTokens]> = [
    ["text.primary", "bg.surface"],
    ["text.primary", "bg.surface2"],
    ["text.secondary", "bg.surface"],
    ["text.secondary", "bg.surface2"],
    ["text.tertiary", "bg.canvas"],
    ["text.tertiary", "bg.surface"],
    ["text.tertiary", "bg.surface2"],
    ["danger.fg", "bg.surface"],
  ];
  const brandPairs: Array<[keyof ColorTokens, keyof ColorTokens]> = [
    ["accent.pi", "bg.surface"],
    ["accent.codex", "bg.surface"],
    ["accent.claude", "bg.surface"],
    ["status.running", "bg.surface"],
    ["status.needsYou", "bg.surface"],
    ["status.done", "bg.surface"],
    ["status.error", "bg.surface"],
  ];

  for (const mode of ["dark", "light"] as const) {
    test(`${mode}: text pairs meet AA and primary/secondary CTA contrast`, () => {
      const c = tokens.color[mode];
      expect(contrastRatio(c["text.primary"], c["bg.surface"])).toBeGreaterThanOrEqual(12);
      expect(contrastRatio(c["text.secondary"], c["bg.surface"])).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(c["text.secondary"], c["bg.surface2"])).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(c["danger.fg"], c["bg.surface"])).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(c["primary.fg"], c["primary.bg"])).toBeGreaterThanOrEqual(12);
      expect(contrastRatio(c["secondary.fg"], c["secondary.bg"])).toBeGreaterThanOrEqual(10);
      for (const [fg, bg] of textPairs) {
        expect(contrastRatio(c[fg], c[bg])).toBeGreaterThanOrEqual(4.5);
      }
    });

    test(`${mode}: agent accents and status colours stay legible for large text/graphics`, () => {
      const c = tokens.color[mode];
      const floor = mode === "dark" ? 4.5 : 3;
      for (const [fg, bg] of brandPairs) {
        expect(contrastRatio(c[fg], c[bg])).toBeGreaterThanOrEqual(floor);
      }
    });

    test(`${mode}: diff foregrounds meet AA on their tinted backgrounds`, () => {
      const c = tokens.color[mode];
      const addBg = over(c["diff.add.bg"], c["bg.surface"]);
      const delBg = over(c["diff.del.bg"], c["bg.surface"]);
      expect(contrastRatio(c["diff.add.fg"], addBg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(c["diff.del.fg"], delBg)).toBeGreaterThanOrEqual(4.5);
    });
  }
});
