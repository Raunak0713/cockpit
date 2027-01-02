import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { palette } from "../theme/tokens.ts";
import { ActivityBars } from "./ActivityBars.tsx";
import { typography } from "./colors.ts";
import { Icon } from "./Icon.tsx";

export interface StepLineProps {
  label: string;
  /** Commands are written the way a machine reads them. */
  isCommand?: boolean;
  /** What a screen reader says after the label. */
  spoken?: string;
  state: "busy" | "done" | "failed" | "ended";
  isOpen: boolean;
  /** Left out if there is nothing more to see. */
  onPress?: () => void;
  mode?: "dark" | "light";
  /** At the right edge. */
  children?: ReactNode;
}

/** One quiet line for something the agent did on its way to an answer. Opens if there is more. */
export function StepLine({ label, state, isOpen, onPress, mode = "dark", ...rest }: StepLineProps) {
  const { isCommand = false, spoken, children } = rest;
  const colors = palette(mode);
  const quiet = colors["text.tertiary"];
  const hint = onPress ? (isOpen ? "show less" : "show all of it") : undefined;
  return (
    <Pressable
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={[label, spoken, hint].filter(Boolean).join(", ")}
      accessibilityState={{ expanded: isOpen }}
      disabled={!onPress}
      onPress={onPress}
      hitSlop={{ top: 4, bottom: 4 }}
      style={styles.line}
    >
      <View style={styles.mark}>
        {state === "busy" ? (
          <ActivityBars color={colors["status.running"]} size={12} />
        ) : state === "done" ? (
          <Icon name={onPress ? (isOpen ? "down" : "forward") : "check"} color={quiet} size={12} />
        ) : (
          <Icon
            name="close"
            color={state === "failed" ? colors["status.error"] : quiet}
            size={12}
          />
        )}
      </View>
      <Text
        numberOfLines={isOpen ? undefined : 1}
        style={[
          typography(isCommand ? "code" : "step"),
          styles.label,
          { color: colors["text.secondary"] },
        ]}
      >
        {label}
      </Text>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  line: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 36,
  },
  mark: {
    width: 14,
    alignItems: "center",
  },
  label: {
    flex: 1,
  },
});
