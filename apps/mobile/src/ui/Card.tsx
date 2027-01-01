import type { ReactNode } from "react";
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { palette, tokens } from "../theme/tokens.ts";

export interface CardProps {
  children: ReactNode;
  accentColor?: string;
  onPress?: () => void;
  mode?: "dark" | "light";
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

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
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors["border.hairline"],
    padding: 16,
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
    top: 14,
    bottom: 14,
    width: 2,
    borderTopRightRadius: 2,
    borderBottomRightRadius: 2,
  },
  pressed: {
    opacity: 0.92,
  },
});
