import type { Approval } from "@cockpit/protocol";
import { StyleSheet, Text, View } from "react-native";
import { type ColorTokens, palette } from "../theme/tokens.ts";
import { typography, withAlpha } from "./colors.ts";

export type Risk = Approval["risk"][number];

const RISK_META: Record<Risk, { label: string; colorKey: keyof ColorTokens }> = {
  runs_command: { label: "RUNS COMMAND", colorKey: "text.secondary" },
  writes_files: { label: "WRITES FILES", colorKey: "accent.pi" },
  network: { label: "NETWORK", colorKey: "accent.codex" },
  destructive: { label: "DESTRUCTIVE", colorKey: "danger.fg" },
  outside_repo: { label: "OUTSIDE REPO", colorKey: "status.needsYou" },
  opaque: { label: "HARD TO CHECK", colorKey: "status.needsYou" },
};

export function RiskChip({ risk, mode = "dark" }: { risk: Risk; mode?: "dark" | "light" }) {
  const colors = palette(mode);
  const meta = RISK_META[risk];
  const color = colors[meta.colorKey];
  const raw = color.startsWith("#") ? color : "#F5F2E8";
  return (
    <View style={[styles.chip, { borderColor: withAlpha(raw, 0.45) }]}>
      <Text style={[typography("chip"), { color }]}>[{meta.label}]</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderWidth: 1,
    borderRadius: 2,
  },
});
