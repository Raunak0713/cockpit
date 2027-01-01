import { StyleSheet, View } from "react-native";
import { palette } from "../theme/tokens.ts";
import { withAlpha } from "./colors.ts";

function Glow({
  color,
  size,
  left,
  top,
  right,
  bottom,
  intensity,
}: {
  color: string;
  size: number;
  left?: number;
  top?: number;
  right?: number;
  bottom?: number;
  intensity: number;
}) {
  const layers: Array<[number, number]> = [
    [1, 0.04],
    [0.88, 0.06],
    [0.76, 0.09],
    [0.64, 0.13],
    [0.52, 0.18],
    [0.4, 0.25],
    [0.28, 0.35],
    [0.17, 0.5],
  ];
  return (
    <View style={[styles.glowWrap, { left, top, right, bottom, width: size, height: size }]}>
      {layers.map(([scale, alpha]) => (
        <View
          key={scale}
          style={[
            styles.glowRing,
            {
              width: size * scale,
              height: size * scale,
              borderRadius: size,
              backgroundColor: withAlpha(color, intensity * alpha),
            },
          ]}
        />
      ))}
    </View>
  );
}

export function AmbientBackground({ mode = "dark" }: { mode?: "dark" | "light" }) {
  const colors = palette(mode);
  const strength = mode === "dark" ? 0.03 : 0.02;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Glow color={colors["accent.pi"]} size={340} left={-140} top={-120} intensity={strength} />
      <Glow color={colors["accent.codex"]} size={300} right={-150} top={120} intensity={strength * 0.8} />
      <Glow color={colors["accent.claude"]} size={320} right={-120} bottom={-160} intensity={strength * 0.7} />
    </View>
  );
}

const styles = StyleSheet.create({
  glowWrap: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
  },
  glowRing: {
    position: "absolute",
  },
  centered: {
    alignSelf: "center",
  },
});
