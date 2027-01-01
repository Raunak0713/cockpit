import type { SessionStatus } from "@cockpit/protocol";
import { StyleSheet, Text, View } from "react-native";
import { palette } from "../theme/tokens.ts";
import { statusMeta, typography, withAlpha } from "./colors.ts";
import { PulseDot } from "./PulseDot.tsx";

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
  const muted = status === "idle" || status === "closed";
  return (
    <View
      accessibilityLabel={`Status: ${text}`}
      style={[
        styles.chip,
        {
          backgroundColor: muted ? colors["bg.surface2"] : withAlpha(color, 0.12),
          borderColor: muted ? colors["border.hairline"] : withAlpha(color, 0.3),
        },
      ]}
    >
      <PulseDot color={color} size={6} pulse={meta.pulse} />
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
  label: {
    textTransform: "none",
  },
});
