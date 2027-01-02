import { StyleSheet, Text, View } from "react-native";
import { palette, tokens } from "../theme/tokens.ts";
import { typography } from "./colors.ts";

export interface CodeBlockProps {
  code: string;
  mode?: "dark" | "light";
  maxLines?: number;
  label?: string;
}

export function CodeBlock({ code, mode = "dark", maxLines = 12, label }: CodeBlockProps) {
  const colors = palette(mode);
  const lines = code.split("\n");
  const clamped = lines.slice(0, maxLines).join("\n");
  const truncated = lines.length > maxLines;
  return (
    <View style={[styles.block, { backgroundColor: colors["bg.surface"] }]}>
      {label ? (
        <Text style={[typography("caption"), { color: colors["text.tertiary"] }]}>{label}</Text>
      ) : null}
      <Text selectable style={[typography("code"), { color: colors["text.primary"] }]}>
        {clamped}
        {truncated ? "\n…" : ""}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    borderRadius: tokens.radius.card,
    padding: 14,
    gap: 6,
  },
});
