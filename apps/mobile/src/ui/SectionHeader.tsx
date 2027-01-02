import { StyleSheet, Text, View } from "react-native";
import { palette } from "../theme/tokens.ts";
import { typography } from "./colors.ts";

export function SectionHeader({
  label,
  right,
  mode = "dark",
}: {
  label: string;
  right?: string;
  mode?: "dark" | "light";
}) {
  const colors = palette(mode);
  return (
    <View style={styles.row}>
      <Text
        accessibilityRole="header"
        style={[typography("caption"), styles.label, { color: colors["text.secondary"] }]}
      >
        {label}
      </Text>
      {right ? (
        <Text style={[typography("caption"), { color: colors["text.tertiary"] }]}>{right}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: 8,
    marginTop: 28,
    marginBottom: 6,
  },
  label: {
    fontWeight: "600",
  },
});
