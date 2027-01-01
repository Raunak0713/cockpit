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
  const text = (label ?? meta.label).toUpperCase();
  const muted = status === "idle" || status === "closed";
  const urgent = status === "needs_you";
  const color = urgent
    ? colors["primary.fg"]
    : muted
      ? colors["text.tertiary"]
      : colors[meta.colorKey];
  const border = urgent
    ? colors["status.needsYou"]
    : muted
      ? colors["border.hairline"]
      : withAlpha(colors[meta.colorKey].startsWith("#") ? colors[meta.colorKey] : "#F5F2E8", 0.45);
  return (
    <View
      accessibilityLabel={`Status: ${text}`}
      style={[
        styles.chip,
        {
          backgroundColor: urgent ? colors["status.needsYou"] : "transparent",
          borderColor: border,
        },
      ]}
    >
      {urgent ? null : <PulseDot color={color} size={5} pulse={meta.pulse} />}
      <Text style={[typography("chip"), styles.label, { color }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 2,
    borderWidth: 1,
  },
  label: {
    letterSpacing: 1,
  },
});
