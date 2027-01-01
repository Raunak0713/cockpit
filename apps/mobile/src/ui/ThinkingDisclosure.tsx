import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { palette, tokens } from "../theme/tokens.ts";
import { typography } from "./colors.ts";

export interface ThinkingDisclosureProps {
  text?: string;
  durationMs?: number;
  mode?: "dark" | "light";
}

export function ThinkingDisclosure({ text, durationMs, mode = "dark" }: ThinkingDisclosureProps) {
  const [open, setOpen] = useState(false);
  const colors = palette(mode);
  const seconds = Math.max(1, Math.round((durationMs ?? 0) / 1000));
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Thought for ${seconds} seconds`}
        onPress={() => setOpen((v) => !v)}
        style={[styles.row, { borderColor: colors["border.hairline"] }]}
      >
        <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
          ✦ Thought for {seconds}s
        </Text>
        <Text style={[typography("caption"), { color: colors["text.tertiary"] }]}>
          {open ? "▾" : "▸"}
        </Text>
      </Pressable>
      {open && text ? (
        <View
          style={[
            styles.body,
            { backgroundColor: colors["bg.surface2"], borderColor: colors["border.hairline"] },
          ]}
        >
          <Text style={[typography("code"), { color: colors["text.secondary"] }]}>{text}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: tokens.radius.cardSmall,
    borderWidth: StyleSheet.hairlineWidth,
    backgroundColor: "transparent",
  },
  body: {
    marginTop: 6,
    padding: 12,
    borderRadius: tokens.radius.cardSmall,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
