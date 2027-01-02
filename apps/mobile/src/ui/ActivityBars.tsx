import { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import { useReducedMotion } from "./use-reduced-motion.ts";

const REST = [0.45, 1, 0.65];

/** Three bars that rise and fall while an agent works. The only looping movement in the app. */
export function ActivityBars({ color, size = 14 }: { color: string; size?: number }) {
  const reduced = useReducedMotion();
  const phase = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) {
      phase.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(phase, {
        toValue: 1,
        duration: 1100,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [phase, reduced]);
  const width = Math.max(2, Math.round(size / 5));
  return (
    <View style={[styles.row, { height: size, gap: width }]}>
      {REST.map((rest, i) => (
        <Animated.View
          key={rest}
          style={{
            width,
            height: size,
            borderRadius: width,
            backgroundColor: color,
            transform: [
              {
                scaleY: phase.interpolate({
                  inputRange: [0, 0.25, 0.5, 0.75, 1],
                  outputRange:
                    i === 1 ? [rest, 0.4, 0.8, 0.3, rest] : [rest, 0.9, 0.35, 1 - rest / 2, rest],
                }),
              },
            ],
          }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
  },
});
