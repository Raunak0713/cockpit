import { StyleSheet, Text, View } from "react-native";
import { palette } from "../theme/tokens.ts";
import { typography } from "./colors.ts";

export interface CodeBlockProps {
  code: string;
  mode?: "dark" | "light";
  maxLines?: number;
  label?: string;
}

export function CodeBlock({
  code,
  mode = "dark",
  maxLines = 12,
  label = "$ COMMAND",
}: CodeBlockProps) {
  const colors = palette(mode);
  const lines = code.split("\n");
  const clamped = lines.slice(0, maxLines).join("\n");
  const truncated = lines.length > maxLines;
  return (
    <View
      style={[
        styles.block,
        { backgroundColor: colors["bg.canvas"], borderColor: colors["border.hairline"] },
      ]}
    >
      <View style={[styles.header, { borderBottomColor: colors["border.hairline"] }]}>
        <Text style={[typography("chip"), { color: colors["status.needsYou"] }]}>{label}</Text>
      </View>
      <Text selectable style={[styles.text, typography("code"), { color: colors["text.primary"] }]}>
        {clamped}
        {truncated ? "\n…" : ""}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    borderWidth: 1,
  },
  header: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderBottomWidth: 1,
  },
  text: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
});
