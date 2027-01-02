import type { AgentKind } from "@cockpit/protocol";
import { StyleSheet, View } from "react-native";
import { palette } from "../theme/tokens.ts";
import { AgentLogo } from "./AgentLogo.tsx";
import { agentMeta, withAlpha } from "./colors.ts";

export interface AgentBadgeProps {
  agent: AgentKind;
  size?: 20 | 28 | 32 | 40;
  live?: boolean;
  mode?: "dark" | "light";
}

/** Logo tile using the real agent brand mark. */
export function AgentBadge({ agent, size = 28, live = false, mode = "dark" }: AgentBadgeProps) {
  const accent = palette(mode)[agentMeta(agent).accentKey];
  return (
    <View
      accessibilityLabel={`${agent} agent${live ? ", active" : ""}`}
      style={[
        styles.badge,
        {
          width: size,
          height: size,
          borderRadius: size * 0.28,
          backgroundColor: withAlpha(accent, 0.2),
          borderColor: withAlpha(accent, 0.3),
        },
      ]}
    >
      <AgentLogo agent={agent} size={Math.round(size * 0.6)} mode={mode} />
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
});
