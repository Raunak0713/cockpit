import { StyleSheet, Text, View } from "react-native";
import { palette } from "../theme/tokens.ts";
import { splitCode } from "../util/code-text.ts";
import { typography } from "./colors.ts";

export interface MessageBubbleProps {
  role: "user" | "assistant" | "system";
  text: string;
  streaming?: boolean;
  mode?: "dark" | "light";
}

/** You speak in a bubble, the agent writes on the page, and the system whispers. */
export function MessageBubble({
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
      <View style={[styles.user, { backgroundColor: colors["bg.surface3"] }]}>
        <Text style={[typography("body"), { color: colors["text.primary"] }]}>{text}</Text>
      </View>
    );
  }
  return (
    <Text style={[typography("body"), { color: colors["text.primary"] }]}>
      {splitCode(text).map((part) =>
        part.isCode ? (
          <Text
            key={part.at}
            style={[typography("code"), { backgroundColor: colors["bg.surface2"] }]}
          >
            {part.text}
          </Text>
        ) : (
          part.text
        ),
      )}
      {streaming ? <Text style={{ color: colors["text.tertiary"] }}> ▍</Text> : null}
    </Text>
  );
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
