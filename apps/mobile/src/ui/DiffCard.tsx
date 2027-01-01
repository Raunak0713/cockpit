import type { TimelineItem } from "@cockpit/protocol";
import { StyleSheet, Text, View } from "react-native";
import { palette, tokens } from "../theme/tokens.ts";
import { typography, withAlpha } from "./colors.ts";

export function DiffCard({
  diff,
  mode = "dark",
}: {
  diff: NonNullable<TimelineItem["diff"]>;
  mode?: "dark" | "light";
}) {
  const colors = palette(mode);
  const additions = diff.additions ?? diff.files.reduce((sum, f) => sum + f.additions, 0);
  const deletions = diff.deletions ?? diff.files.reduce((sum, f) => sum + f.deletions, 0);
  const total = Math.max(1, additions + deletions);
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors["bg.surface"], borderColor: colors["border.hairline"] },
      ]}
    >
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={[typography("bodyStrong"), { color: colors["text.primary"] }]}>
            {diff.files.length} file{diff.files.length === 1 ? "" : "s"} changed
          </Text>
          <View style={styles.statRow}>
            <Text style={[typography("chip"), { color: colors["diff.add.fg"] }]}>+{additions}</Text>
            <Text style={[typography("chip"), { color: colors["diff.del.fg"] }]}>−{deletions}</Text>
          </View>
        </View>
        <View style={styles.diffBar}>
          <View
            style={{
              width: `${Math.round((additions / total) * 100)}%`,
              backgroundColor: colors["diff.add.fg"],
              borderRadius: 999,
            }}
          />
          <View
            style={{
              flex: 1,
              backgroundColor: colors["diff.del.fg"],
              borderRadius: 999,
            }}
          />
        </View>
      </View>
      {diff.files.map((file) => (
        <View key={file.path} style={[styles.fileRow, { borderTopColor: colors["border.hairline"] }]}>
          <View
            style={[
              styles.fileDot,
              { backgroundColor: withAlpha(colors["diff.add.fg"], 0.16), borderColor: withAlpha(colors["diff.add.fg"], 0.4) },
            ]}
          />
          <Text
            numberOfLines={1}
            style={[styles.path, typography("codeSmall"), { color: colors["text.secondary"] }]}
          >
            {file.path}
          </Text>
          <Text style={[typography("codeSmall"), { color: colors["diff.add.fg"] }]}>
            +{file.additions}
          </Text>
          <Text style={[typography("codeSmall"), { color: colors["diff.del.fg"] }]}>
            −{file.deletions}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: tokens.radius.cardSmall,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 12,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  statRow: {
    flexDirection: "row",
    gap: 5,
  },
  diffBar: {
    flexDirection: "row",
    width: 64,
    height: 5,
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: "transparent",
  },
  fileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  fileDot: {
    width: 7,
    height: 7,
    borderRadius: 2,
    borderWidth: StyleSheet.hairlineWidth,
  },
  path: {
    flex: 1,
  },
});
