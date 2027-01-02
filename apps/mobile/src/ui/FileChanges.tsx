import type { Approval } from "@cockpit/protocol";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { palette, tokens } from "../theme/tokens.ts";
import { countLines, type DiffBlock, diffBlocks, firstLines, reveal } from "../util/diff.ts";
import { Button } from "./Button.tsx";
import { typography } from "./colors.ts";

/** More than this is slow to draw at once. The rest is one tap away. */
export const SHOWN_LINES = 200;

const SIGN = { add: "+ ", del: "− ", ctx: "  ", place: "" } as const;
const SPOKEN = { add: "Added", del: "Removed", ctx: "Unchanged", place: "" } as const;

type File = NonNullable<Approval["files"]>[number];

/** Each file of a request, and every line that would change in it. */
export function FileChanges({ files, mode = "dark" }: { files: File[]; mode?: "dark" | "light" }) {
  // Two changes to one file have the same path.
  return files.map((file, n) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: the files of a request never change
    <FileChange key={n} file={file} mode={mode} />
  ));
}

function FileChange({ file, mode }: { file: File; mode: "dark" | "light" }) {
  const colors = palette(mode);
  const [showsAll, setShowsAll] = useState(false);
  const { path, additions = 0, deletions = 0, diff } = file;
  const all = diff ? diffBlocks(diff) : [];
  const count = countLines(all);
  const isCut = !showsAll && count > SHOWN_LINES;
  const look: Record<DiffBlock["type"], { color: string; backgroundColor?: string }> = {
    add: { color: colors["diff.add.fg"], backgroundColor: colors["diff.add.bg"] },
    del: { color: colors["diff.del.fg"], backgroundColor: colors["diff.del.bg"] },
    ctx: { color: colors["diff.ctx.fg"] },
    place: { color: colors["text.tertiary"] },
  };
  return (
    <View style={styles.file}>
      <Text selectable style={[typography("codeSmall"), { color: colors["text.primary"] }]}>
        {`${reveal(path)} (+${additions} −${deletions})`}
      </Text>
      {count > 0 ? (
        <View style={[styles.lines, { backgroundColor: colors["bg.canvas"] }]}>
          {(isCut ? firstLines(all, SHOWN_LINES) : all).map(({ type, lines }, n) => (
            <Text
              // biome-ignore lint/suspicious/noArrayIndexKey: the lines of a request never change
              key={n}
              selectable
              accessibilityLabel={`${SPOKEN[type]} ${lines.join("\n")}`.trim()}
              style={[typography("codeSmall"), styles.block, look[type]]}
            >
              {lines.map((line) => SIGN[type] + line).join("\n")}
            </Text>
          ))}
        </View>
      ) : (
        <Text style={[typography("caption"), { color: colors["text.tertiary"] }]}>
          The agent didn't say which lines change
        </Text>
      )}
      {isCut ? (
        <Button label={`Show all ${count} lines`} onPress={() => setShowsAll(true)} mode={mode} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  file: {
    gap: 8,
  },
  lines: {
    borderRadius: tokens.radius.card,
    overflow: "hidden",
    paddingVertical: 8,
  },
  block: {
    paddingHorizontal: 12,
    paddingVertical: 2,
  },
});
