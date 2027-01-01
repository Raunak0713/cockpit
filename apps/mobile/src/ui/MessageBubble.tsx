import { StyleSheet, Text, View } from "react-native";
import { palette } from "../theme/tokens.ts";
import { typography } from "./colors.ts";

export interface MessageBubbleProps {
  role: "user" | "assistant" | "system";
  text: string;
  streaming?: boolean;
  streamingColor?: string;
  mode?: "dark" | "light";
}

export function MessageBubble({
  role,
  text,
  streaming = false,
  streamingColor,
  mode = "dark",
}: MessageBubbleProps) {
  const colors = palette(mode);
  if (role === "system") {
    return (
      <View style={styles.systemRow}>
        <View style={[styles.systemLine, { backgroundColor: colors["border.hairline"] }]} />
        <Text style={[styles.systemText, typography("caption"), { color: colors["text.tertiary"] }]}>
          {text}
        </Text>
        <View style={[styles.systemLine, { backgroundColor: colors["border.hairline"] }]} />
      </View>
    );
  }
  if (role === "user") {
    return (
      <View
        style={[
          styles.userBubble,
          {
            backgroundColor: colors["bg.surface3"],
            borderColor: colors["border.hairline"],
          },
        ]}
      >
        <Text style={[typography("body"), { color: colors["text.primary"] }]}>{text}</Text>
      </View>
    );
  }
  return (
    <View style={styles.assistantWrap}>
      <Text style={[typography("body"), { color: colors["text.primary"] }]}>
        {text}
        {streaming ? (
          <Text style={{ color: streamingColor ?? colors["accent.pi"] }}> ▍</Text>
        ) : null}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  userBubble: {
    alignSelf: "flex-end",
    maxWidth: "84%",
    borderRadius: 20,
    borderBottomRightRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  assistantWrap: {
    paddingRight: 6,
    paddingTop: 2,
  },
  systemRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 2,
  },
  systemLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
  systemText: {
    textAlign: "center",
  },
});
