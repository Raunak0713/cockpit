import { useEffect, useRef } from "react";
import { Animated, StyleSheet, View } from "react-native";

/** Hard-blinking square cursor used as a live/running indicator. */
export function PulseDot({
  color,
  size = 6,
  pulse = false,
}: {
  color: string;
  size?: number;
  pulse?: boolean;
}) {
  const anim = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!pulse) {
      anim.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(anim, {
          toValue: 0.2,
          duration: 420,
          useNativeDriver: true,
        }),
        Animated.timing(anim, {
          toValue: 1,
          duration: 420,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, anim]);
  return (
    <View style={[styles.wrap, { width: size, height: size }]}>
      <Animated.View
        style={{ width: size, height: size, backgroundColor: color, opacity: anim }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
    justifyContent: "center",
  },
});
