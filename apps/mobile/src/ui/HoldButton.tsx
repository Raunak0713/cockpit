import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import { palette, tokens } from "../theme/tokens.ts";
import { typography, withAlpha } from "./colors.ts";
import { HOLD_TO_ALLOW_MS } from "./copy.ts";
import { createHold } from "./hold.ts";

export interface HoldButtonProps {
  label: string;
  onConfirm?: () => void;
  disabled?: boolean;
  mode?: "dark" | "light";
}

/**
 * Has to be held until it fills. A screen reader can't hold, so there the first activation arms the
 * button and the second one confirms.
 */
export function HoldButton({ label, onConfirm, disabled = false, mode = "dark" }: HoldButtonProps) {
  const colors = palette(mode);
  const fill = useRef(new Animated.Value(0)).current;
  const [width, setWidth] = useState(0);
  const [hint, setHint] = useState<"idle" | "short" | "armed">("idle");
  const confirm = useRef(onConfirm);
  confirm.current = onConfirm;
  const hold = useRef(
    createHold(HOLD_TO_ALLOW_MS, {
      confirm: () => confirm.current?.(),
      tooShort: () => setHint("short"),
    }),
  ).current;
  useEffect(
    () => () => {
      hold.cancel();
      fill.stopAnimation();
    },
    [fill, hold],
  );
  const start = () => {
    setHint("idle");
    hold.press();
    Animated.timing(fill, {
      toValue: 1,
      duration: HOLD_TO_ALLOW_MS,
      easing: Easing.linear,
      useNativeDriver: true,
    }).start();
  };
  const release = () => {
    hold.release();
    Animated.timing(fill, { toValue: 0, duration: 160, useNativeDriver: true }).start();
  };
  const text =
    hint === "short"
      ? "Keep holding to allow"
      : hint === "armed"
        ? "Activate again to allow"
        : label;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={text}
      accessibilityHint="Hold to confirm"
      accessibilityState={{ disabled }}
      accessibilityActions={[{ name: "activate" }]}
      onAccessibilityAction={() => {
        if (disabled) return;
        if (hint === "armed") onConfirm?.();
        else setHint("armed");
      }}
      disabled={disabled}
      onPressIn={start}
      onPressOut={release}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={[
        styles.button,
        {
          backgroundColor: withAlpha(colors["status.needsYou"], 0.16),
          borderColor: colors["status.needsYou"],
        },
      ]}
    >
      <Animated.View
        style={[
          styles.fill,
          {
            width,
            backgroundColor: withAlpha(colors["status.needsYou"], 0.4),
            transform: [
              { translateX: fill.interpolate({ inputRange: [0, 1], outputRange: [-width, 0] }) },
            ],
          },
        ]}
      />
      <View>
        <Text style={[typography("button"), { color: colors["text.primary"] }]}>{text}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 54,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderRadius: tokens.radius.pill,
    overflow: "hidden",
  },
  fill: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
  },
});
