import type { AgentKind } from "@cockpit/protocol";
import { Image, type ImageSourcePropType } from "react-native";

const AGENT_LOGOS: Record<AgentKind, ImageSourcePropType> = {
  pi: require("../../assets/agents/pi.png"),
  codex: require("../../assets/agents/codex.png"),
  claude: require("../../assets/agents/claude.png"),
};

/** The pi and Codex marks are near-white, so light surfaces need their dark versions. */
const ON_LIGHT: Partial<Record<AgentKind, ImageSourcePropType>> = {
  pi: require("../../assets/agents/pi-dark.png"),
  codex: require("../../assets/agents/codex-dark.png"),
};

/** pi's file is a full square with no margin, so it is drawn smaller to match the round marks. */
const SCALE: Record<AgentKind, number> = { pi: 0.78, codex: 1, claude: 1 };

export function logoSource(agent: AgentKind, mode: "dark" | "light"): ImageSourcePropType {
  return (mode === "light" ? ON_LIGHT[agent] : undefined) ?? AGENT_LOGOS[agent];
}

export function AgentLogo({
  agent,
  size = 20,
  mode = "dark",
}: {
  agent: AgentKind;
  size?: number;
  mode?: "dark" | "light";
}) {
  const drawn = Math.round(size * SCALE[agent]);
  return (
    <Image
      source={logoSource(agent, mode)}
      accessibilityLabel={`${agent} logo`}
      style={{ width: drawn, height: drawn, margin: (size - drawn) / 2 }}
      resizeMode="contain"
    />
  );
}
