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
  return (
    <View
      accessibilityLabel={`${meta.label} agent${live ? ", active" : ""}`}
      style={[
        styles.badge,
        {
          width: size,
          height: size,
          borderRadius: size * 0.34,
          backgroundColor: withAlpha(accent, 0.14),
          borderColor: withAlpha(accent, 0.34),
        },
      ]}
    >
      <Text
        style={{
          color: accent,
          fontSize: size * 0.48,
          fontWeight: tokens.typography.button.weight,
          lineHeight: size * 0.64,
        }}
      >
        {meta.glyph}
      </Text>
      {live ? (
        <View
          style={[
            styles.dot,
            {
              backgroundColor: accent,
              borderColor: colors["bg.canvas"],
              width: Math.max(7, size * 0.26),
              height: Math.max(7, size * 0.26),
            },
          ]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
  },
  dot: {
    position: "absolute",
    top: -3,
    right: -3,
    borderRadius: 999,
    borderWidth: 1.5,
  },
});
