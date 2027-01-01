import { StyleSheet, Text, View } from "react-native";
import { palette } from "../theme/tokens.ts";
import { typography } from "./colors.ts";

export interface MessageBubbleProps {
  role: "user" | "assistant" | "system";
  text: string;
  streaming?: boolean;
  mode?: "dark" | "light";
}

export function MessageBubble({ role, text, streaming = false, mode = "dark" }: MessageBubbleProps) {
  const colors = palette(mode);
  if (role === "system") {
    return (
      <Text style={[styles.system, typography("caption"), { color: colors["text.tertiary"] }]}>
        {text}
      </Text>
    );
  }
  if (role === "user") {
    return (
      <View style={[styles.userBubble, { backgroundColor: colors["bg.surface2"] }]}>
        <Text style={[typography("body"), { color: colors["text.primary"] }]}>{text}</Text>
      </View>
    );
  }
  return (
    <View style={styles.assistantWrap}>
      <Text style={[typography("body"), { color: colors["text.primary"] }]}>
        {text}
        {streaming ? <Text style={{ color: colors["accent.pi"] }}> ▍</Text> : null}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  userBubble: {
    alignSelf: "flex-end",
    maxWidth: "82%",
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  assistantWrap: {
    paddingRight: 8,
  },
  system: {
    textAlign: "center",
    paddingVertical: 4,
  },
});
