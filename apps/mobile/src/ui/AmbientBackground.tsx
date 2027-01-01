import { StyleSheet, View } from "react-native";
import { palette } from "../theme/tokens.ts";

/** Field-instrument backdrop: flat ink canvas with 1px rule grid. No glows or gradients. */
export function AmbientBackground({ mode = "dark" }: { mode?: "dark" | "light" }) {
  const colors = palette(mode);
  const horizontals = [168, 360, 560, 760];
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[styles.vLine, { left: 15, backgroundColor: colors["border.hairline"] }]} />
      <View style={[styles.vLine, { right: 15, backgroundColor: colors["border.hairline"] }]} />
      {horizontals.map((top) => (
        <View
          key={top}
          style={[styles.hLine, { top, backgroundColor: colors["border.hairline"], opacity: 0.5 }]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  vLine: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: StyleSheet.hairlineWidth,
  },
  hLine: {
    position: "absolute",
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
  },
});
