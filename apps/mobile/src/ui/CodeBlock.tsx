import { StyleSheet, Text, View } from "react-native";
import { palette, tokens } from "../theme/tokens.ts";
import { typography } from "./colors.ts";

export interface CodeBlockProps {
  code: string;
  mode?: "dark" | "light";
  maxLines?: number;
}

export function CodeBlock({ code, mode = "dark", maxLines = 12 }: CodeBlockProps) {
  const colors = palette(mode);
  const lines = code.split("\n");
  const clamped = lines.slice(0, maxLines).join("\n");
  const truncated = lines.length > maxLines;
  return (
    <View
      style={[
        styles.block,
        { backgroundColor: colors["bg.surface2"], borderColor: colors["border.hairline"] },
      ]}
    >
      <Text
        selectable
        style={[
          typography("code"),
          { color: colors["text.primary"], fontFamily: tokens.typography.code.family === "mono" ? "Menlo" : undefined },
        ]}
      >
        {clamped}
        {truncated ? "\n…" : ""}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    borderRadius: tokens.radius.code,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
});
