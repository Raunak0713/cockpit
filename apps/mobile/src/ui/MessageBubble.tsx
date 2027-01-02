import type { AgentKind } from "@cockpit/protocol";
import { StyleSheet, Text, View } from "react-native";
import { palette } from "../theme/tokens.ts";
import { AgentText } from "./AgentText.tsx";
import { agentMeta, typography, withAlpha } from "./colors.ts";

export interface MessageBubbleProps {
  /** Whose chat it is. Your bubbles and the code in its answers have its colour. */
  agent: AgentKind;
  role: "user" | "assistant" | "system";
  text: string;
  streaming?: boolean;
  mode?: "dark" | "light";
}

/** You speak in a bubble, the agent writes on the page, and the system whispers. */
export function MessageBubble({
  agent,
  role,
  text,
  streaming = false,
  mode = "dark",
}: MessageBubbleProps) {
  const colors = palette(mode);
  if (role === "system") {
    return (
      <Text style={[typography("caption"), styles.system, { color: colors["text.tertiary"] }]}>
        {text}
      </Text>
    );
  }
  if (role === "user") {
    return (
      <View
        style={[
          styles.user,
          { backgroundColor: withAlpha(colors[agentMeta(agent).accentKey], 0.18) },
        ]}
      >
        <Text style={[typography("body"), { color: colors["text.primary"] }]}>{text}</Text>
      </View>
    );
  }
  return <AgentText {...{ agent, text, streaming, mode }} />;
}

const styles = StyleSheet.create({
  user: {
    alignSelf: "flex-end",
    maxWidth: "86%",
    borderRadius: 20,
    borderBottomRightRadius: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  system: {
    textAlign: "center",
  },
});
