import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { palette } from "../theme/tokens.ts";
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
        <Text style={[typography("chip"), { color: colors["text.secondary"] }]}>
          {open ? "▾" : "▸"} THINKING / {seconds}S
        </Text>
        <Text style={[typography("chip"), { color: colors["text.tertiary"] }]}>
          {open ? "COLLAPSE" : "EXPAND"}
        </Text>
      </Pressable>
      {open && text ? (
        <View
          style={[
            styles.body,
            { backgroundColor: colors["bg.surface"], borderColor: colors["border.hairline"] },
          ]}
        >
          <View style={[styles.bar, { backgroundColor: colors["status.needsYou"] }]} />
          <Text style={[styles.text, typography("codeSmall"), { color: colors["text.secondary"] }]}>
            {text}
          </Text>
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
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  body: {
    marginTop: 6,
    borderWidth: 1,
    padding: 12,
    flexDirection: "row",
    gap: 10,
  },
  bar: {
    width: 2,
  },
  text: {
    flex: 1,
  },
});
