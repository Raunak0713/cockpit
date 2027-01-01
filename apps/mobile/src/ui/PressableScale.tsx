import type { ReactNode } from "react";
import { useRef } from "react";
import {
  Animated,
  Pressable,
  type StyleProp,
  type ViewStyle,
  type AccessibilityRole,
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
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={() => animate(0.97)}
      onPressOut={() => animate(1)}
      disabled={disabled}
      style={outerStyle}
    >
      <Animated.View style={[style, { transform: [{ scale }], opacity: disabled ? 0.5 : 1 }]}>
        {children}
      </Animated.View>
    </Pressable>
  );
}
