import type { AgentKind } from "@cockpit/protocol";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { palette, tokens } from "../theme/tokens.ts";
import { agentMeta, typography } from "./colors.ts";
import { Icon } from "./Icon.tsx";
import { PressableScale } from "./PressableScale.tsx";
import { useScreenInsets } from "./use-screen-insets.ts";

// iOS puts the extra height of a line above its text, so here the text would sit too low.
const { lineHeight: _tooLow, ...inputType } = typography("body");

export type SendWhen = "steer" | "follow_up";

export interface ComposerProps {
  agent: AgentKind;
  running?: boolean;
  /** A stop is on its way. */
  stopping?: boolean;
  compact?: boolean;
  /** What was typed here before. */
  draft?: string;
  onDraft?: (text: string) => void;
  mode?: "dark" | "light";
  /** What answers here, such as "Opus · High". A tap changes it. */
  model?: string;
  onModel?: () => void;
  onSend?: (text: string, when: SendWhen) => void;
  onStop?: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
}

const WHEN: Array<{ key: SendWhen; label: string }> = [
  { key: "steer", label: "Send now" },
  { key: "follow_up", label: "After this run" },
];

/** Send and Stop are separate buttons, so a running agent can be steered as well as stopped. */
export function Composer({
  agent,
  running = false,
  stopping = false,
  compact = false,
  draft = "",
  onDraft,
  mode = "dark",
  model,
  onModel,
  onSend,
  onStop,
  onFocus,
  onBlur,
}: ComposerProps) {
  const colors = palette(mode);
  const insets = useScreenInsets();
  const [text, setText] = useState(draft);
  const [when, setWhen] = useState<SendWhen>("steer");
  const canSend = text.trim() !== "";
  const write = (next: string) => {
    setText(next);
    onDraft?.(next);
  };
  const send = () => {
    if (!canSend) return;
    onSend?.(text.trim(), when);
    write("");
  };
  return (
    <View style={[styles.wrap, { paddingBottom: compact ? 8 : insets.bottom }]}>
      {running && canSend ? (
        <View style={styles.whenRow}>
          {WHEN.map(({ key, label }) => {
            const selected = when === key;
            return (
              <Pressable
                key={key}
                accessibilityRole="radio"
                accessibilityLabel={label}
                accessibilityState={{ checked: selected }}
                onPress={() => setWhen(key)}
                hitSlop={{ top: 5, bottom: 5 }}
                style={[
                  styles.when,
                  { backgroundColor: selected ? colors["bg.surface3"] : "transparent" },
                ]}
              >
                <Text
                  style={[
                    typography("caption"),
                    { color: selected ? colors["text.primary"] : colors["text.tertiary"] },
                  ]}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <View style={styles.bar}>
        <View style={[styles.field, { backgroundColor: colors["bg.surface2"] }]}>
          <TextInput
            value={text}
            onChangeText={write}
            placeholder={`Message ${agentMeta(agent).label}`}
            placeholderTextColor={colors["text.tertiary"]}
            accessibilityLabel={`Message ${agentMeta(agent).label}`}
            onFocus={onFocus}
            onBlur={onBlur}
            multiline
            numberOfLines={1}
            style={[inputType, styles.input, { color: colors["text.primary"] }]}
          />
          <View style={styles.tools}>
            {model ? (
              <PressableScale
                accessibilityLabel={`Change model and effort: ${model}`}
                onPress={onModel}
                outerStyle={styles.modelOuter}
                style={styles.model}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    typography("caption"),
                    styles.modelText,
                    { color: colors["text.secondary"] },
                  ]}
                >
                  {model}
                </Text>
                <Icon name="down" color={colors["text.secondary"]} size={11} />
              </PressableScale>
            ) : null}
            <PressableScale
              accessibilityLabel="Send"
              disabled={!canSend}
              dimDisabled={false}
              onPress={send}
              outerStyle={styles.sendOuter}
              style={[
                styles.send,
                { backgroundColor: canSend ? colors["text.primary"] : colors["bg.surface3"] },
              ]}
            >
              <Icon
                name="up"
                color={canSend ? colors["bg.canvas"] : colors["text.tertiary"]}
                size={17}
              />
            </PressableScale>
          </View>
        </View>
        {running ? (
          <PressableScale
            accessibilityLabel={stopping ? "Stopping" : "Stop"}
            disabled={stopping}
            onPress={onStop}
            style={[styles.stop, { borderColor: colors["danger.border"] }]}
          >
            <Icon name="stop" color={colors["danger.fg"]} size={18} />
          </PressableScale>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: 12,
    paddingTop: 8,
    gap: 6,
  },
  whenRow: {
    flexDirection: "row",
    gap: 4,
    paddingHorizontal: 4,
  },
  when: {
    minHeight: 34,
    justifyContent: "center",
    paddingHorizontal: 14,
    borderRadius: tokens.radius.pill,
  },
  bar: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
  },
  field: {
    flex: 1,
    borderRadius: tokens.radius.input,
  },
  input: {
    maxHeight: 120,
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 4,
  },
  tools: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
  },
  modelOuter: {
    flexShrink: 1,
  },
  model: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 44,
    paddingLeft: 18,
    paddingRight: 6,
  },
  modelText: {
    flexShrink: 1,
  },
  sendOuter: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  send: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  stop: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
});
