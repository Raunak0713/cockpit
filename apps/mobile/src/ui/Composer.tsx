import type { AgentKind } from "@cockpit/protocol";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { palette } from "../theme/tokens.ts";
import { typography } from "./colors.ts";
import { PressableScale } from "./PressableScale.tsx";

export interface ComposerProps {
  agent: AgentKind;
  running?: boolean;
  compact?: boolean;
  mode?: "dark" | "light";
  onSend?: () => void;
  onStop?: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
}

export function Composer({
  agent,
  running = false,
  compact = false,
  mode = "dark",
  onSend,
  onStop,
  onFocus,
  onBlur,
}: ComposerProps) {
  const colors = palette(mode);
  const [sendMode, setSendMode] = useState<"steer" | "follow_up">("steer");
  return (
    <View
      style={[
        styles.wrap,
        { backgroundColor: colors["bg.canvas"], borderTopColor: colors["border.strong"] },
        compact ? styles.wrapCompact : null,
      ]}
    >
      {running ? (
        <View style={styles.segmentRow}>
          <View style={[styles.segments, { borderColor: colors["border.hairline"] }]}>
            {(["steer", "follow_up"] as const).map((m) => {
              const selected = sendMode === m;
              return (
                <Pressable
                  key={m}
                  accessibilityRole="button"
                  accessibilityLabel={m === "steer" ? "Steer now" : "Follow up after"}
                  onPress={() => setSendMode(m)}
                  style={[
                    styles.segmentItem,
                    {
                      backgroundColor: selected ? colors["text.primary"] : "transparent",
                    },
                  ]}
                >
                  <Text
                    style={[
                      typography("chip"),
                      { color: selected ? colors["bg.canvas"] : colors["text.tertiary"] },
                    ]}
                  >
                    {m === "steer" ? "STEER NOW" : "FOLLOW UP"}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={[typography("chip"), { color: colors["text.tertiary"] }]}>
            {sendMode === "steer" ? "INJECTED MID-RUN" : "QUEUED UNTIL DONE"}
          </Text>
        </View>
      ) : null}
      <View
        style={[
          styles.bar,
          { backgroundColor: colors["bg.surface"], borderColor: colors["border.hairline"] },
        ]}
      >
        <Text style={[styles.prompt, typography("code"), { color: colors["status.needsYou"] }]}>
          ›
        </Text>
        <TextInput
          placeholder={`message ${agent}…`}
          placeholderTextColor={colors["text.tertiary"]}
          accessibilityLabel={`Message ${agent}`}
          onFocus={onFocus}
          onBlur={onBlur}
          multiline
          style={[styles.input, typography("code"), { color: colors["text.primary"] }]}
        />
        <PressableScale
          accessibilityLabel={running ? "Stop" : "Send"}
          onPress={running ? onStop : onSend}
          style={[
            styles.action,
            { backgroundColor: running ? colors["status.error"] : colors["status.needsYou"] },
          ]}
        >
          <Text style={[styles.actionGlyph, { color: colors["primary.fg"] }]}>
            {running ? "■" : "↑"}
          </Text>
        </PressableScale>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderTopWidth: 1,
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 24,
    gap: 8,
  },
  wrapCompact: {
    paddingBottom: 8,
  },
  segmentRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 2,
  },
  segments: {
    flexDirection: "row",
    borderWidth: 1,
  },
  segmentItem: {
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    paddingLeft: 10,
    paddingRight: 5,
    paddingVertical: 5,
  },
  prompt: {},
  input: {
    flex: 1,
    maxHeight: 110,
    paddingTop: 7,
    paddingBottom: 7,
    paddingHorizontal: 8,
  },
  action: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  actionGlyph: {
    fontSize: 16,
    fontWeight: "800",
  },
});
