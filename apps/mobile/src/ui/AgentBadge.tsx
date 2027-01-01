import type { AgentKind } from "@cockpit/protocol";
import { StyleSheet, View } from "react-native";
import { palette } from "../theme/tokens.ts";
import { AgentLogo } from "./AgentLogo.tsx";

export interface AgentBadgeProps {
  agent: AgentKind;
  size?: 20 | 28 | 40;
  live?: boolean;
  mode?: "dark" | "light";
}

/** Square logo tile using the real agent brand mark. */
export function AgentBadge({ agent, size = 28, live = false, mode = "dark" }: AgentBadgeProps) {
  const colors = palette(mode);
  return (
    <View
      accessibilityLabel={`${agent} agent${live ? ", active" : ""}`}
      style={[
        styles.badge,
        {
          width: size,
          height: size,
          backgroundColor: "#101010",
          borderColor: colors["border.strong"],
        },
      ]}
    >
      <AgentLogo agent={agent} size={Math.round(size * 0.68)} mode={mode} />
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
