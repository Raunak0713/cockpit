import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { palette, tokens } from "../theme/tokens.ts";
import { typography, withAlpha } from "./colors.ts";

export interface ThinkingDisclosureProps {
  text?: string;
  durationMs?: number;
  mode?: "dark" | "light";
}

export function ThinkingDisclosure({ text, durationMs, mode = "dark" }: ThinkingDisclosureProps) {
  const [open, setOpen] = useState(false);
  const colors = palette(mode);
  const seconds = Math.max(1, Math.round((durationMs ?? 0) / 1000));
  const accent = colors["accent.pi"];
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Thought for ${seconds} seconds`}
        onPress={() => setOpen((v) => !v)}
        style={[
          styles.row,
          {
            backgroundColor: withAlpha(accent, 0.06),
            borderColor: withAlpha(accent, 0.18),
          },
        ]}
      >
        <View style={styles.left}>
          <Text style={{ color: accent, fontSize: 12 }}>✦</Text>
          <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
            Thought for {seconds}s
          </Text>
        </View>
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
          <View style={[styles.quoteBar, { backgroundColor: withAlpha(accent, 0.5) }]} />
          <Text style={[styles.bodyText, typography("code"), { color: colors["text.secondary"] }]}>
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
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: tokens.radius.cardSmall,
    borderWidth: StyleSheet.hairlineWidth,
  },
  left: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  body: {
    marginTop: 6,
    padding: 12,
    borderRadius: tokens.radius.cardSmall,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    gap: 10,
  },
  quoteBar: {
    width: 2,
    borderRadius: 2,
  },
  bodyText: {
    flex: 1,
  },
});
