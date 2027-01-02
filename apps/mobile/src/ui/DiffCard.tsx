import type { TimelineItem } from "@cockpit/protocol";
import { StyleSheet, Text, View } from "react-native";
import { palette } from "../theme/tokens.ts";
import { typography } from "./colors.ts";

/** File name first, because on a phone the folder is what gets cut. */
export function splitPath(path: string): { name: string; folder: string } {
  const at = path.lastIndexOf("/");
  return { name: path.slice(at + 1), folder: at > 0 ? path.slice(0, at) : "" };
}

/** Changed files as plain rows. Sits below a step. */
export function DiffCard({
  diff,
  mode = "dark",
}: {
  diff: NonNullable<TimelineItem["diff"]>;
  mode?: "dark" | "light";
}) {
  const colors = palette(mode);
  return (
    <View style={styles.list}>
      {diff.files.map((file) => {
        const { name, folder } = splitPath(file.path);
        return (
          <View
            key={file.path}
            accessible
            accessibilityLabel={`${file.path}, ${file.additions} added, ${file.deletions} removed`}
            style={styles.row}
          >
            <Text
              numberOfLines={1}
              style={[typography("codeSmall"), styles.path, { color: colors["text.tertiary"] }]}
            >
              <Text style={{ color: colors["text.primary"] }}>{name}</Text>
              {folder ? `  ${folder}` : ""}
            </Text>
            <LineCounts {...file} mode={mode} />
          </View>
        );
      })}
    </View>
  );
}

export interface LineCountsProps {
  additions: number;
  deletions: number;
  mode?: "dark" | "light";
}

/** How much changed. Leaves out what is zero. */
export function LineCounts({ additions, deletions, mode = "dark" }: LineCountsProps) {
  const colors = palette(mode);
  return (
    <View style={styles.counts}>
      {additions > 0 ? (
        <Text style={[typography("codeSmall"), { color: colors["diff.add.fg"] }]}>
          +{additions}
        </Text>
      ) : null}
      {deletions > 0 ? (
        <Text style={[typography("codeSmall"), { color: colors["diff.del.fg"] }]}>
          −{deletions}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: 6,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  counts: {
    flexDirection: "row",
    gap: 8,
  },
  path: {
    flex: 1,
  },
});
