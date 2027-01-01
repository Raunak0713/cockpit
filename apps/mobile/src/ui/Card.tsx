import type { ReactNode } from "react";
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { palette, tokens } from "../theme/tokens.ts";
import { withAlpha } from "./colors.ts";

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
    overflow: "hidden",
  };
  const inner = (
    <>
      {accentColor ? (
        <>
          <View style={[styles.accentRail, { backgroundColor: accentColor }]} />
          <View
            style={[styles.accentGlow, { backgroundColor: withAlpha(accentColor, 0.08) }]}
          />
        </>
      ) : null}
      <View
        pointerEvents="none"
        style={[styles.highlight, { backgroundColor: withAlpha("#FFFFFF", mode === "dark" ? 0.03 : 0.5) }]}
      />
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
    width: 3,
    borderTopRightRadius: 3,
    borderBottomRightRadius: 3,
  },
  accentGlow: {
    position: "absolute",
    left: -50,
    top: -30,
    width: 180,
    height: 180,
    borderRadius: 999,
  },
  highlight: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 1,
  },
  pressed: {
    opacity: 0.92,
  },
});
