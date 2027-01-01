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
      <Text style={[styles.label, typography("chip"), { color: colors["text.primary"] }]}>
        {label}
      </Text>
      {typeof count === "number" ? (
        <View
          style={[
            styles.countBox,
            { borderColor: colors["border.strong"], backgroundColor: colors["bg.surface"] },
          ]}
        >
          <Text style={[typography("chip"), { color: colors["status.needsYou"] }]}>
            {String(count).padStart(2, "0")}
          </Text>
        </View>
      ) : null}
      <View style={[styles.rule, { backgroundColor: colors["border.hairline"] }]} />
      {right ? (
        <Text style={[typography("chip"), { color: colors["text.tertiary"] }]}>{right}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 22,
    marginBottom: 8,
  },
  label: {
    letterSpacing: 1.4,
  },
  countBox: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderWidth: 1,
    borderRadius: 2,
  },
  rule: {
    flex: 1,
    height: 1,
  },
});
