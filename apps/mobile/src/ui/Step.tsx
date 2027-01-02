import type { TimelineItem } from "@cockpit/protocol";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { palette, tokens } from "../theme/tokens.ts";
import { hunkBlocks } from "../util/diff.ts";
import { typography } from "./colors.ts";
import { toolSummary } from "./copy.ts";
import { DiffCard, LineCounts } from "./DiffCard.tsx";
import { DiffLines } from "./FileChanges.tsx";
import { StepLine } from "./StepLine.tsx";

export interface StepProps {
  item: TimelineItem;
  startsOpen?: boolean;
  mode?: "dark" | "light";
}

/** One step the agent took. Only a failure shows its output before you open it. */
export function Step({ item, startsOpen = false, mode = "dark" }: StepProps) {
  const colors = palette(mode);
  const [isOpen, setIsOpen] = useState(startsOpen);
  const { title, detail, meta, failed, done } = toolSummary(item);
  const { tool, diff } = item;
  const preview = tool?.resultPreview === meta ? undefined : tool?.resultPreview;
  const output = diff ? undefined : (tool?.output ?? preview)?.trimEnd();
  const shown = isOpen ? output : failed ? preview?.trimEnd() : undefined;
  const files = diff?.files ?? [];
  const only = files.length === 1 ? files[0] : undefined;
  const changes = files.flatMap(({ path, hunks }) =>
    hunks && hunks.length > 0 ? [{ path, blocks: hunkBlocks(hunks) }] : [],
  );
  const canOpen = Boolean(output || detail || changes.length > 0);
  const spoken = [meta, only ? `${only.additions} added, ${only.deletions} removed` : ""];
  return (
    <View>
      <StepLine
        label={title}
        isCommand={tool?.name === "bash"}
        spoken={spoken.filter(Boolean).join(", ")}
        state={item.status === "streaming" ? "busy" : done ? "done" : failed ? "failed" : "ended"}
        isOpen={isOpen}
        onPress={canOpen ? () => setIsOpen((before) => !before) : undefined}
        mode={mode}
      >
        {only && done ? <LineCounts {...only} mode={mode} /> : null}
        {meta && !(only && done) ? (
          <Text
            style={[
              typography("caption"),
              { color: failed ? colors["danger.fg"] : colors["text.tertiary"] },
            ]}
          >
            {meta}
          </Text>
        ) : null}
      </StepLine>
      {diff && files.length > 1 ? (
        <View style={styles.files}>
          <DiffCard diff={diff} mode={mode} />
        </View>
      ) : null}
      {(isOpen && detail) || shown ? (
        <View style={[styles.box, { backgroundColor: colors["bg.surface"] }]}>
          {isOpen && detail ? (
            <Text selectable style={[typography("codeSmall"), { color: colors["text.tertiary"] }]}>
              {detail}
            </Text>
          ) : null}
          {shown ? (
            <Text
              selectable
              style={[
                typography("codeSmall"),
                { color: failed ? colors["danger.fg"] : colors["text.secondary"] },
              ]}
            >
              {shown}
            </Text>
          ) : null}
          {isOpen && tool?.truncated ? (
            <Text style={[typography("caption"), { color: colors["text.tertiary"] }]}>
              Only a part of the output was kept.
            </Text>
          ) : null}
        </View>
      ) : null}
      {isOpen
        ? changes.map(({ path, blocks }) => (
            <View key={path} style={styles.lines}>
              <DiffLines blocks={blocks} background={colors["bg.surface"]} mode={mode} />
            </View>
          ))
        : null}
    </View>
  );
}

const styles = StyleSheet.create({
  files: {
    paddingLeft: 24,
    paddingBottom: 6,
  },
  box: {
    borderRadius: tokens.radius.card,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginVertical: 4,
    gap: 6,
  },
  lines: {
    marginVertical: 4,
  },
});
