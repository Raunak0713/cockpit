import type { SessionStatus } from "@cockpit/protocol";
import { StyleSheet, Text, View } from "react-native";
import { palette, tokens } from "../theme/tokens.ts";
import { ActivityBars } from "./ActivityBars.tsx";
import { statusMeta, typography } from "./colors.ts";

export interface StatusChipProps {
  status: SessionStatus;
  label?: string;
  mode?: "dark" | "light";
}

/** Status in words. Only "needs you" gets a filled background. */
export function StatusChip({ status, label, mode = "dark" }: StatusChipProps) {
  const colors = palette(mode);
  const meta = statusMeta(status);
  const text = label ?? meta.label;
  const urgent = status === "needs_you";
  const color = urgent ? colors["primary.fg"] : colors[meta.colorKey];
  return (
    <View
      accessible
      accessibilityLabel={`Status: ${text}`}
      style={[
        styles.chip,
        urgent ? [styles.urgent, { backgroundColor: colors["primary.bg"] }] : null,
      ]}
    >
      {meta.pulse ? <ActivityBars color={color} size={12} /> : null}
      <Text style={[typography("caption"), styles.label, { color }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "center",
    gap: 6,
    borderRadius: tokens.radius.pill,
  },
  urgent: {
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  label: {
    fontWeight: "600",
  },
});
