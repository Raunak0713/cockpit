import type { Approval } from "@cockpit/protocol";
import { StyleSheet, Text, View } from "react-native";
import { palette, type ColorTokens } from "../theme/tokens.ts";
import { typography, withAlpha } from "./colors.ts";

export type Risk = Approval["risk"][number];

const RISK_META: Record<Risk, { label: string; colorKey: keyof ColorTokens }> = {
  runs_command: { label: "Runs command", colorKey: "text.secondary" },
  writes_files: { label: "Writes files", colorKey: "accent.pi" },
  network: { label: "Network", colorKey: "accent.codex" },
  destructive: { label: "Destructive", colorKey: "danger.fg" },
  outside_repo: { label: "Outside repo", colorKey: "status.needsYou" },
};

export function RiskChip({ risk, mode = "dark" }: { risk: Risk; mode?: "dark" | "light" }) {
  const colors = palette(mode);
  const meta = RISK_META[risk];
  const color = colors[meta.colorKey];
  return (
    <View
      style={[
        styles.chip,
        { backgroundColor: withAlpha("#FFFFFF", 0.06), borderColor: colors["border.hairline"] },
      ]}
    >
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[typography("chip"), { color }]}>{meta.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 999,
  },
});
