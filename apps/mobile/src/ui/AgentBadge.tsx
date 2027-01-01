import type { AgentKind } from "@cockpit/protocol";
import { StyleSheet, Text, View } from "react-native";
import { palette, tokens } from "../theme/tokens.ts";
import { agentMeta, withAlpha } from "./colors.ts";

export interface AgentBadgeProps {
  agent: AgentKind;
  size?: 20 | 28 | 40;
  live?: boolean;
  mode?: "dark" | "light";
}

export function AgentBadge({ agent, size = 28, live = false, mode = "dark" }: AgentBadgeProps) {
  const colors = palette(mode);
  const meta = agentMeta(agent);
  const accent = colors[meta.accentKey];
  const radius = size * 0.32;
  return (
    <View
      accessibilityLabel={`${meta.label} agent${live ? ", active" : ""}`}
      style={[
        styles.badge,
        {
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: withAlpha(accent, 0.16),
        },
      ]}
    >
      <Text
        style={{
          color: accent,
          fontSize: size * 0.5,
          fontWeight: tokens.typography.button.weight,
          lineHeight: size * 0.62,
        }}
      >
        {meta.glyph}
      </Text>
      {live ? <View style={[styles.dot, { backgroundColor: accent }]} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignItems: "center",
    justifyContent: "center",
  },
  dot: {
    position: "absolute",
    top: -2,
    right: -2,
    width: 7,
    height: 7,
    borderRadius: 999,
  },
});
