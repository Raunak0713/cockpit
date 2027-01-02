import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { palette } from "../theme/tokens.ts";
import { typography } from "./colors.ts";
import { formatDuration } from "./copy.ts";
import { Icon } from "./Icon.tsx";

export interface ThinkingDisclosureProps {
  text?: string;
  durationMs?: number;
  mode?: "dark" | "light";
}

export function ThinkingDisclosure({ text, durationMs, mode = "dark" }: ThinkingDisclosureProps) {
  const [open, setOpen] = useState(false);
  const colors = palette(mode);
  const label =
    typeof durationMs === "number" ? `Thought for ${formatDuration(durationMs)}` : "Thinking";
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded: open }}
        disabled={!text}
        onPress={() => setOpen((v) => !v)}
        hitSlop={{ top: 8, bottom: 8 }}
        style={styles.row}
      >
        <Text style={[typography("caption"), { color: colors["text.tertiary"] }]}>{label}</Text>
        {text ? (
          <Icon name={open ? "down" : "forward"} color={colors["text.tertiary"]} size={11} />
        ) : null}
      </Pressable>
      {open && text ? (
        <Text
          style={[
            typography("caption"),
            styles.text,
            { color: colors["text.secondary"], borderLeftColor: colors["border.strong"] },
          ]}
        >
          {text}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 28,
  },
  text: {
    borderLeftWidth: 2,
    paddingLeft: 12,
    marginTop: 4,
  },
});
