import type { ReactNode } from "react";
import { type StyleProp, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { palette, tokens } from "../theme/tokens.ts";
import { typography } from "./colors.ts";
import { PressableScale } from "./PressableScale.tsx";

export type ButtonKind = "signal" | "solid" | "quiet" | "danger" | "ink" | "inkOutline";

export interface ButtonProps {
  label: string;
  onPress?: () => void;
  /** signal answers a request. ink and inkOutline sit on a lime surface. */
  kind?: ButtonKind;
  icon?: ReactNode;
  disabled?: boolean;
  accessibilityLabel?: string;
  outerStyle?: StyleProp<ViewStyle>;
  mode?: "dark" | "light";
}

export function buttonColors(kind: ButtonKind, mode: "dark" | "light" = "dark") {
  const c = palette(mode);
  const clear = "transparent";
  switch (kind) {
    case "signal":
      return { bg: c["primary.bg"], fg: c["primary.fg"], border: clear };
    case "solid":
      return { bg: c["text.primary"], fg: c["bg.canvas"], border: clear };
    case "quiet":
      return { bg: c["secondary.bg"], fg: c["secondary.fg"], border: clear };
    case "danger":
      return { bg: clear, fg: c["danger.fg"], border: c["danger.border"] };
    case "ink":
      return { bg: c["text.onPrimary"], fg: c["status.needsYou"], border: clear };
    case "inkOutline":
      return { bg: clear, fg: c["text.onPrimary"], border: c["text.onPrimary"] };
  }
}

export function Button({
  label,
  onPress,
  kind = "quiet",
  icon,
  disabled = false,
  accessibilityLabel,
  outerStyle,
  mode = "dark",
}: ButtonProps) {
  const c = palette(mode);
  const colors = disabled
    ? { bg: c["bg.surface2"], fg: c["text.tertiary"], border: "transparent" }
    : buttonColors(kind, mode);
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      dimDisabled={false}
      accessibilityLabel={accessibilityLabel ?? label}
      outerStyle={outerStyle}
      style={[styles.button, { backgroundColor: colors.bg, borderColor: colors.border }]}
    >
      {icon ? <View>{icon}</View> : null}
      <Text numberOfLines={1} style={[typography("button"), { color: colors.fg }]}>
        {label}
      </Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 50,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: 18,
    borderWidth: 1,
    borderRadius: tokens.radius.pill,
  },
});
