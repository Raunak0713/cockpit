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

/** Square instrument stamp: geometric shape + monochrome value per agent. */
export function AgentBadge({ agent, size = 28, live = false, mode = "dark" }: AgentBadgeProps) {
  const colors = palette(mode);
  const meta = agentMeta(agent);
  const accent = colors[meta.accentKey];
  const dim = size < 26;
  return (
    <View
      accessibilityLabel={`${meta.label} agent${live ? ", active" : ""}`}
      style={[
        styles.badge,
        {
          width: size,
          height: size,
          borderColor: withAlpha(accent === "#F5F2E8" ? "#F5F2E8" : accent.startsWith("#") ? accent : "#A8A69A", 0.55),
          backgroundColor: colors["bg.canvas"],
        },
      ]}
    >
      <Text
        style={{
          color: accent,
          fontSize: dim ? 10 : size * 0.4,
          lineHeight: dim ? 13 : size * 0.55,
          fontWeight: tokens.typography.button.weight,
        }}
      >
        {meta.glyph}
      </Text>
      {live ? (
        <View
          style={[
            styles.live,
            {
              backgroundColor: colors["status.needsYou"],
              width: Math.max(5, size * 0.19),
              height: Math.max(5, size * 0.19),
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
    borderWidth: 1,
    borderRadius: 2,
  },
  live: {
    position: "absolute",
    top: -3,
    right: -3,
  },
});
