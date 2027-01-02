import { StyleSheet, View } from "react-native";

export type IconName =
  ("back" | "forward" | "down" | "up") | ("plus" | "close" | "stop" | "check" | "trash");

/** Small marks drawn from plain views, so the app needs no icon font. */
export function Icon({ name, color, size = 16 }: { name: IconName; color: string; size?: number }) {
  const stroke = Math.max(1.5, size / 8);
  const bar = { backgroundColor: color, borderRadius: stroke, position: "absolute" } as const;
  const chevron = (rotate: string, offset: { x?: number; y?: number }) => (
    <View
      style={{
        width: size * 0.56,
        height: size * 0.56,
        borderTopWidth: stroke,
        borderRightWidth: stroke,
        borderColor: color,
        transform: [{ translateX: offset.x ?? 0 }, { translateY: offset.y ?? 0 }, { rotate }],
      }}
    />
  );
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.box, { width: size, height: size }]}
    >
      {name === "back" ? chevron("-135deg", { x: size * 0.12 }) : null}
      {name === "forward" ? chevron("45deg", { x: -size * 0.12 }) : null}
      {name === "down" ? chevron("135deg", { y: -size * 0.12 }) : null}
      {name === "up" ? (
        <>
          {chevron("-45deg", { y: -size * 0.02 })}
          <View style={[bar, { width: stroke, height: size * 0.8, top: size * 0.12 }]} />
        </>
      ) : null}
      {name === "plus" || name === "close" ? (
        <View
          style={[
            styles.box,
            { width: size, height: size },
            name === "close" ? styles.turned : null,
          ]}
        >
          <View style={[bar, { width: size * 0.84, height: stroke }]} />
          <View style={[bar, { width: stroke, height: size * 0.84 }]} />
        </View>
      ) : null}
      {name === "stop" ? (
        <View
          style={{
            width: size * 0.7,
            height: size * 0.7,
            borderRadius: size * 0.12,
            backgroundColor: color,
          }}
        />
      ) : null}
      {name === "trash" ? (
        <>
          <View style={[bar, { width: size * 0.34, height: stroke, top: size * 0.04 }]} />
          <View style={[bar, { width: size * 0.9, height: stroke, top: size * 0.18 }]} />
          <View
            style={{
              position: "absolute",
              top: size * 0.3,
              width: size * 0.66,
              height: size * 0.66,
              borderWidth: stroke,
              borderTopWidth: 0,
              borderColor: color,
              borderBottomLeftRadius: size * 0.16,
              borderBottomRightRadius: size * 0.16,
            }}
          />
        </>
      ) : null}
      {name === "check" ? (
        <View
          style={{
            width: size * 0.38,
            height: size * 0.7,
            borderRightWidth: stroke,
            borderBottomWidth: stroke,
            borderColor: color,
            transform: [{ translateY: -size * 0.08 }, { rotate: "45deg" }],
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    alignItems: "center",
    justifyContent: "center",
  },
  turned: {
    transform: [{ rotate: "45deg" }],
  },
});
