import type { ReactNode } from "react";
import { Pressable, type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import { palette, tokens } from "../theme/tokens.ts";

export interface CardProps {
  children: ReactNode;
  accentColor?: string;
  onPress?: () => void;
  mode?: "dark" | "light";
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

/** Flat panel with an optional left rail. */
export function Card({
  children,
  accentColor,
  onPress,
  mode = "dark",
  style,
  accessibilityLabel,
}: CardProps) {
  const colors = palette(mode);
  const base: ViewStyle = {
    backgroundColor: colors["bg.surface"],
    borderRadius: tokens.radius.card,
    padding: 14,
    overflow: "hidden",
  };
  const inner = (
    <>
      {accentColor ? <View style={[styles.accentRail, { backgroundColor: accentColor }]} /> : null}
      {children}
    </>
  );
  if (onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={onPress}
        style={({ pressed }) => [base, style, pressed ? styles.pressed : null]}
      >
        {inner}
      </Pressable>
    );
  }
  return (
    <View accessibilityLabel={accessibilityLabel} style={[base, style]}>
      {inner}
    </View>
  );
}

const styles = StyleSheet.create({
  accentRail: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: 3,
  },
  pressed: {
    opacity: 0.85,
  },
});
