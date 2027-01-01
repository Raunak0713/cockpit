import type { TimelineItem } from "@cockpit/protocol";
import { StyleSheet, Text, View } from "react-native";
import { palette } from "../theme/tokens.ts";
import { typography } from "./colors.ts";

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
        <Text style={[typography("chip"), { color: colors["text.primary"] }]}>
          DIFF / {String(diff.files.length).padStart(2, "0")} FILES
        </Text>
        <Text style={[typography("chip"), { color: colors["diff.add.fg"] }]}>+{additions}</Text>
        <Text style={[typography("chip"), { color: colors["diff.del.fg"] }]}>−{deletions}</Text>
      </View>
      <View style={styles.bar}>
        <View
          style={{
            width: `${Math.round((additions / total) * 100)}%`,
            backgroundColor: colors["diff.add.fg"],
          }}
        />
        <View style={{ flex: 1, backgroundColor: colors["diff.del.fg"] }} />
      </View>
      {diff.files.map((file) => (
        <View
          key={file.path}
          style={[styles.fileRow, { borderTopColor: colors["border.hairline"] }]}
        >
          <Text style={[typography("chip"), { color: colors["text.tertiary"] }]}>M</Text>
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
    borderWidth: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  bar: {
    flexDirection: "row",
    height: 3,
  },
  fileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
  },
  path: {
    flex: 1,
  },
});
