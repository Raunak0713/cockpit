import type { SessionStatus } from "@cockpit/protocol";
import { StyleSheet, Text, View } from "react-native";
import { palette } from "../theme/tokens.ts";
import { statusMeta, typography } from "./colors.ts";

export interface StatusChipProps {
  status: SessionStatus;
  label?: string;
  mode?: "dark" | "light";
}

export function StatusChip({ status, label, mode = "dark" }: StatusChipProps) {
  const colors = palette(mode);
  const meta = statusMeta(status);
  const color = colors[meta.colorKey];
  const text = label ?? meta.label;
  return (
    <View
      accessibilityLabel={`Status: ${text}`}
      style={[
        styles.chip,
        {
          backgroundColor: status === "idle" || status === "closed" ? colors["bg.surface2"] : `${color}22`,
          borderColor: `${color}44`,
        },
      ]}
    >
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[styles.label, typography("chip"), { color }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 999,
  },
  label: {
    textTransform: "none",
  },
});
