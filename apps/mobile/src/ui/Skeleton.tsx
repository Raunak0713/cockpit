import { type DimensionValue, StyleSheet, View } from "react-native";
import { palette } from "../theme/tokens.ts";

export interface SkeletonProps {
  width?: DimensionValue;
  height?: number;
  radius?: number;
  mode?: "dark" | "light";
}

export function Skeleton({
  width = "100%",
  height = 14,
  radius = 6,
  mode = "dark",
}: SkeletonProps) {
  const colors = palette(mode);
  return (
    <View
      accessibilityLabel="Loading"
      style={{
        width,
        height,
        borderRadius: radius,
        backgroundColor: colors["bg.surface2"],
      }}
    />
  );
}

export function SessionRowSkeleton({ mode = "dark" }: { mode?: "dark" | "light" }) {
  return (
    <View style={styles.row}>
      <Skeleton width={40} height={40} radius={11} mode={mode} />
      <View style={styles.lines}>
        <Skeleton width="60%" height={12} mode={mode} />
        <Skeleton width="85%" height={10} mode={mode} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: 14,
    paddingVertical: 14,
  },
  lines: {
    flex: 1,
    gap: 7,
    justifyContent: "center",
  },
});
