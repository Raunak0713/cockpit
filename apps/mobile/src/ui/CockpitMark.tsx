import { View } from "react-native";
import { palette } from "../theme/tokens.ts";

export function CockpitMark({
  size = 32,
  mode = "dark",
}: {
  size?: number;
  mode?: "dark" | "light";
}) {
  const colors = palette(mode);
  const mark = Math.max(4, Math.round(size * 0.17));
  return (
    <View
      accessibilityLabel="Cockpit mark"
      style={{
        width: size,
        height: size,
        borderWidth: 1.5,
        borderRadius: size * 0.26,
        borderColor: colors["text.primary"],
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <View style={{ flexDirection: "row", gap: Math.max(2, Math.round(size * 0.08)) }}>
        <View style={{ width: mark, height: mark, backgroundColor: colors["accent.pi"] }} />
        <View style={{ width: mark, height: mark, backgroundColor: colors["accent.codex"] }} />
        <View style={{ width: mark, height: mark, backgroundColor: colors["status.needsYou"] }} />
      </View>
    </View>
  );
}
