import type { ReactNode } from "react";
import { useRef } from "react";
import {
  type AccessibilityRole,
  Animated,
  Pressable,
  type StyleProp,
  type ViewStyle,
} from "react-native";

export interface PressableScaleProps {
  children: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  style?: StyleProp<ViewStyle>;
  outerStyle?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  accessibilityRole?: AccessibilityRole;
  disabled?: boolean;
  selected?: boolean;
  /** Off when the caller already draws its own disabled look. */
  dimDisabled?: boolean;
}

export function PressableScale({
  children,
  onPress,
  onLongPress,
  style,
  outerStyle,
  accessibilityLabel,
  accessibilityRole = "button",
  disabled = false,
  selected,
  dimDisabled = true,
}: PressableScaleProps) {
  const scale = useRef(new Animated.Value(1)).current;
  const animate = (toValue: number) => {
    Animated.spring(scale, {
      toValue,
      useNativeDriver: true,
      damping: 16,
      stiffness: 320,
      mass: 0.6,
    }).start();
  };
  return (
    <Pressable
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled, checked: selected }}
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={() => animate(0.97)}
      onPressOut={() => animate(1)}
      disabled={disabled}
      style={outerStyle}
    >
      <Animated.View
        style={[style, { transform: [{ scale }], opacity: disabled && dimDisabled ? 0.5 : 1 }]}
      >
        {children}
      </Animated.View>
    </Pressable>
  );
}
