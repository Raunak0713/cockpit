import { StyleSheet, View } from "react-native";
import { palette } from "../theme/tokens.ts";

export function CockpitMark({ size = 30, mode = "dark" }: { size?: number; mode?: "dark" | "light" }) {
  const colors = palette(mode);
  const dot = Math.max(4, Math.round(size * 0.2));
  return (
    <View
      accessibilityLabel="Cockpit mark"
      style={[
        styles.mark,
        {
          width: size,
          height: size,
          borderRadius: size * 0.32,
          backgroundColor: colors["bg.surface3"],
          borderColor: colors["border.strong"],
        },
      ]}
    >
      <View
        style={[
          styles.dot,
          {
            width: dot,
            height: dot,
            borderRadius: dot,
            backgroundColor: colors["accent.pi"],
            top: size * 0.18,
            left: size * 0.42,
          },
        ]}
      />
      <View
        style={[
          styles.dot,
          {
            width: dot,
            height: dot,
            borderRadius: dot,
            backgroundColor: colors["accent.codex"],
            bottom: size * 0.2,
            left: size * 0.18,
          },
        ]}
      />
      <View
        style={[
          styles.dot,
          {
            width: dot,
            height: dot,
            borderRadius: dot,
            backgroundColor: colors["accent.claude"],
            bottom: size * 0.2,
            right: size * 0.18,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  mark: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
  },
  dot: {
    position: "absolute",
  },
});
