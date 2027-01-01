import type { AgentKind } from "@cockpit/protocol";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { palette, tokens } from "../theme/tokens.ts";
import { typography } from "./colors.ts";
import { PressableScale } from "./PressableScale.tsx";

export interface ComposerProps {
  agent: AgentKind;
  running?: boolean;
  mode?: "dark" | "light";
  onSend?: () => void;
  onStop?: () => void;
}

export function Composer({ agent, running = false, mode = "dark", onSend, onStop }: ComposerProps) {
  const colors = palette(mode);
  const [sendMode, setSendMode] = useState<"steer" | "follow_up">("steer");
  return (
    <View
      style={[
        styles.wrap,
        { backgroundColor: colors["bg.canvas"], borderTopColor: colors["border.hairline"] },
      ]}
    >
      {running ? (
        <View style={styles.segmentRow}>
          <View style={[styles.segment, { backgroundColor: colors["bg.surface2"] }]}>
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
                    selected ? { backgroundColor: colors["bg.surface3"] } : null,
                  ]}
                >
                  <Text
                    style={[
                      typography("chip"),
                      { color: selected ? colors["text.primary"] : colors["text.tertiary"] },
                    ]}
                  >
                    {m === "steer" ? "Steer now" : "Follow up"}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={[typography("caption"), { color: colors["text.tertiary"] }]}>
            {sendMode === "steer" ? "injected mid-run" : "queued until done"}
          </Text>
        </View>
      ) : null}
      <View
        style={[
          styles.pill,
          { backgroundColor: colors["bg.surface2"], borderColor: colors["border.hairline"] },
        ]}
      >
        <Pressable accessibilityRole="button" accessibilityLabel="Attach" style={styles.attach}>
          <Text style={[styles.attachGlyph, { color: colors["text.tertiary"] }]}>＋</Text>
        </Pressable>
        <TextInput
          placeholder={`Message ${agent}…`}
          placeholderTextColor={colors["text.tertiary"]}
          accessibilityLabel={`Message ${agent}`}
          multiline
          style={[styles.input, typography("body"), { color: colors["text.primary"] }]}
        />
        <PressableScale
          accessibilityLabel={running ? "Stop" : "Send"}
          onPress={running ? onStop : onSend}
          style={[
            styles.action,
            { backgroundColor: running ? colors["status.error"] : colors["primary.bg"] },
          ]}
        >
          <Text
            style={[styles.actionGlyph, { color: running ? "#FFFFFF" : colors["primary.fg"] }]}
          >
            {running ? "■" : "↑"}
          </Text>
        </PressableScale>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 26,
    gap: 8,
  },
  segmentRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 4,
  },
  segment: {
    flexDirection: "row",
    borderRadius: 999,
    padding: 2,
  },
  segmentItem: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  pill: {
    flexDirection: "row",
    alignItems: "flex-end",
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    paddingLeft: 6,
    paddingRight: 6,
    paddingVertical: 6,
    minHeight: 50,
  },
  attach: {
    width: 34,
    height: 34,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  attachGlyph: {
    fontSize: 20,
    lineHeight: 22,
  },
  input: {
    flex: 1,
    maxHeight: 110,
    paddingTop: 8,
    paddingBottom: 8,
    paddingHorizontal: 4,
  },
  action: {
    width: 36,
    height: 36,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 4,
    shadowColor: "#000000",
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  actionGlyph: {
    fontSize: 16,
    fontWeight: "700",
  },
});
