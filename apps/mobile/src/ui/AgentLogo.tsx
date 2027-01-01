import type { AgentKind } from "@cockpit/protocol";
import { Image, type ImageSourcePropType } from "react-native";

const AGENT_LOGOS: Record<AgentKind, ImageSourcePropType> = {
  pi: require("../../assets/agents/pi.png"),
  codex: require("../../assets/agents/codex.png"),
  claude: require("../../assets/agents/claude.png"),
};

export function AgentLogo({
  agent,
  size = 20,
  mode = "dark",
}: {
  agent: AgentKind;
  size?: number;
  mode?: "dark" | "light";
}) {
  // Codex mark is bone-white — give it its brand-blue badge on light surfaces.
  const source =
    agent === "codex" && mode === "light"
      ? require("../../assets/agents/codex-dark.png")
      : AGENT_LOGOS[agent];
  return (
    <Image
      source={source}
      accessibilityLabel={`${agent} logo`}
      style={{ width: size, height: size }}
      resizeMode="contain"
    />
  );
}
