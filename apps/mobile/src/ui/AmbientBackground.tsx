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
  return (
    <View style={[styles.glowWrap, { left, top, right, bottom, width: size, height: size }]}>
      <View
        style={[
          styles.glowRing,
          { width: size, height: size, borderRadius: size, backgroundColor: withAlpha(color, intensity * 0.35) },
        ]}
      />
      <View
        style={[
          styles.glowRing,
          styles.centered,
          {
            width: size * 0.62,
            height: size * 0.62,
            borderRadius: size,
            backgroundColor: withAlpha(color, intensity * 0.55),
          },
        ]}
      />
      <View
        style={[
          styles.glowRing,
          styles.centered,
          {
            width: size * 0.3,
            height: size * 0.3,
            borderRadius: size,
            backgroundColor: withAlpha(color, intensity),
          },
        ]}
      />
    </View>
  );
}

export function AmbientBackground({ mode = "dark" }: { mode?: "dark" | "light" }) {
  const colors = palette(mode);
  const strength = mode === "dark" ? 0.1 : 0.05;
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
