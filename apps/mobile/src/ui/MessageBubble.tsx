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
        <Text style={[typography("chip"), { color: colors["text.tertiary"] }]}>
          {text.toUpperCase()}
        </Text>
        <View style={[styles.systemLine, { backgroundColor: colors["border.hairline"] }]} />
      </View>
    );
  }
  if (role === "user") {
    return (
      <View
        style={[
          styles.userBlock,
          { backgroundColor: colors["bg.surface2"], borderColor: colors["border.hairline"] },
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
          <Text style={{ color: streamingColor ?? colors["status.needsYou"] }}>▮</Text>
        ) : null}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  userBlock: {
    alignSelf: "flex-end",
    maxWidth: "88%",
    borderWidth: 1,
    borderRadius: 2,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  assistantWrap: {
    paddingRight: 4,
    paddingTop: 1,
  },
  systemRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 2,
  },
  systemLine: {
    flex: 1,
    height: 1,
  },
});
