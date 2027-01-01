// WCAG contrast helpers used by the design-system contrast tests.
export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

export function parseColor(input: string): Rgba {
  const hex = /^#([0-9a-fA-F]{6})$/.exec(input.trim());
  if (hex?.[1]) {
    const value = hex[1];
    return {
      r: Number.parseInt(value.slice(0, 2), 16),
      g: Number.parseInt(value.slice(2, 4), 16),
      b: Number.parseInt(value.slice(4, 6), 16),
      a: 1,
    };
  }
  const rgba = /^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([0-9.]+)\s*\)$/.exec(input.trim());
  if (rgba?.[1] && rgba[2] && rgba[3] && rgba[4]) {
    return {
      r: Number.parseInt(rgba[1], 10),
      g: Number.parseInt(rgba[2], 10),
      b: Number.parseInt(rgba[3], 10),
      a: Number.parseFloat(rgba[4]),
    };
  }
  throw new Error(`unsupported color: ${input}`);
}

/** Composite `fg` (possibly translucent) over an opaque `bg`. */
export function blendOver(fg: Rgba, bg: Rgba): Rgba {
  const alpha = fg.a;
  return {
    r: fg.r * alpha + bg.r * (1 - alpha),
    g: fg.g * alpha + bg.g * (1 - alpha),
    b: fg.b * alpha + bg.b * (1 - alpha),
    a: 1,
  };
}

function channelLuminance(channel: number): number {
  const c = channel / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(color: Rgba): number {
  return (
    0.2126 * channelLuminance(color.r) +
    0.7152 * channelLuminance(color.g) +
    0.0722 * channelLuminance(color.b)
  );
}

/**
 * Contrast ratio of `fg` against an opaque `bg` string.
 * Both arguments may be hex or rgba; `fg` is composited over `bg` when translucent.
 */
export function contrastRatio(fg: string, bg: string): number {
  const bgColor = parseColor(bg);
  const fgColor = blendOver(parseColor(fg), bgColor);
  const l1 = relativeLuminance(fgColor);
  const l2 = relativeLuminance(bgColor);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}
