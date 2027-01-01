import { StyleSheet, Text, View } from "react-native";
import { palette } from "../theme/tokens.ts";
import { typography } from "./colors.ts";

export function SectionHeader({
  label,
  count,
  right,
  mode = "dark",
}: {
  label: string;
  count?: number;
  right?: string;
  mode?: "dark" | "light";
}) {
  const colors = palette(mode);
  return (
    <View style={styles.row}>
      <Text style={[styles.label, typography("chip"), { color: colors["text.tertiary"] }]}>
        {label}
      </Text>
      {typeof count === "number" ? (
        <View
          style={[
            styles.countPill,
            { backgroundColor: colors["bg.surface2"], borderColor: colors["border.hairline"] },
          ]}
        >
          <Text style={[typography("chip"), { color: colors["text.secondary"] }]}>{count}</Text>
        </View>
      ) : null}
      <View style={styles.spacer} />
      {right ? (
        <Text style={[typography("caption"), { color: colors["text.tertiary"] }]}>{right}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 18,
    marginBottom: 8,
  },
  label: {
    letterSpacing: 1.1,
  },
  countPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  spacer: {
    flex: 1,
  },
});
