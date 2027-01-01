import { StyleSheet, Text, TextInput, View, Pressable } from "react-native";
import type { AgentKind } from "@cockpit/protocol";
import { palette, tokens } from "../theme/tokens.ts";
import { typography } from "./colors.ts";

export interface ComposerProps {
  agent: AgentKind;
  running?: boolean;
  mode?: "dark" | "light";
  onSend?: () => void;
  onStop?: () => void;
}

export function Composer({ agent, running = false, mode = "dark", onSend, onStop }: ComposerProps) {
  const colors = palette(mode);
  return (
    <View
      style={[
        styles.wrap,
        { backgroundColor: colors["bg.canvas"], borderTopColor: colors["border.hairline"] },
      ]}
    >
      <View style={styles.pillRow}>
        <View
          style={[
            styles.pill,
            { backgroundColor: colors["bg.surface2"], borderColor: colors["border.hairline"] },
          ]}
        >
          <TextInput
            placeholder={`Message ${agent}…`}
            placeholderTextColor={colors["text.tertiary"]}
            accessibilityLabel={`Message ${agent}`}
            multiline
            style={[styles.input, typography("body"), { color: colors["text.primary"] }]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={running ? "Stop" : "Send"}
            onPress={running ? onStop : onSend}
            style={[
              styles.action,
              { backgroundColor: running ? colors["status.error"] : colors["primary.bg"] },
            ]}
          >
            <Text
              style={[
                styles.actionGlyph,
                { color: running ? "#FFFFFF" : colors["primary.fg"] },
              ]}
            >
              {running ? "■" : "↑"}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 26,
  },
  pillRow: {
    flexDirection: "row",
  },
  pill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "flex-end",
    borderRadius: tokens.radius.input,
    borderWidth: StyleSheet.hairlineWidth,
    paddingLeft: 14,
    paddingRight: 6,
    paddingVertical: 5,
    minHeight: 44,
  },
  input: {
    flex: 1,
    maxHeight: 110,
    paddingTop: 6,
    paddingBottom: 6,
  },
  action: {
    width: 34,
    height: 34,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 6,
  },
  actionGlyph: {
    fontSize: 16,
    fontWeight: "700",
  },
});
