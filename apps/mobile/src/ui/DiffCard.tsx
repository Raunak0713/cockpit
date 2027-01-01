import type { TimelineItem } from "@cockpit/protocol";
import { StyleSheet, Text, View } from "react-native";
import { palette, tokens } from "../theme/tokens.ts";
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
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors["bg.surface2"], borderColor: colors["border.hairline"] },
      ]}
    >
      <View style={styles.header}>
        <Text style={[typography("bodyStrong"), { color: colors["text.primary"] }]}>
          {diff.files.length} file{diff.files.length === 1 ? "" : "s"}
        </Text>
        <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
          <Text style={{ color: colors["diff.add.fg"] }}>+{additions}</Text>{" "}
          <Text style={{ color: colors["diff.del.fg"] }}>−{deletions}</Text>
        </Text>
      </View>
      {diff.files.map((file) => (
        <View key={file.path} style={[styles.fileRow, { borderTopColor: colors["border.hairline"] }]}>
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
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  fileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  path: {
    flex: 1,
  },
});
