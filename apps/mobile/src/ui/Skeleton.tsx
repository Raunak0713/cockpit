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
  radius = 0,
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
  const colors = palette(mode);
  return (
    <View
      style={[
        styles.row,
        { backgroundColor: colors["bg.surface"], borderColor: colors["border.hairline"] },
      ]}
    >
      <Skeleton width={28} height={28} mode={mode} />
      <View style={styles.lines}>
        <Skeleton width="60%" height={12} mode={mode} />
        <Skeleton width="85%" height={10} mode={mode} />
        <Skeleton width="40%" height={9} mode={mode} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: 12,
    padding: 14,
    borderWidth: 1,
  },
  lines: {
    flex: 1,
    gap: 7,
    justifyContent: "center",
  },
});
