import { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";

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
          toValue: 0.35,
          duration: 900,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(anim, {
          toValue: 1,
          duration: 900,
          easing: Easing.inOut(Easing.ease),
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
        style={{
          width: size,
          height: size,
          borderRadius: size,
          backgroundColor: color,
          opacity: anim,
        }}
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
