import type { TimelineItem } from "@cockpit/protocol";
import { StyleSheet, Text, View } from "react-native";
import { palette, tokens } from "../theme/tokens.ts";
import { ActivityBars } from "./ActivityBars.tsx";
import { typography } from "./colors.ts";
import { toolSummary } from "./copy.ts";
import { DiffCard } from "./DiffCard.tsx";
import { Icon } from "./Icon.tsx";

/** One step the agent took: outcome mark, what it did, how long, and its files or result. */
export function ToolCard({ item, mode = "dark" }: { item: TimelineItem; mode?: "dark" | "light" }) {
  const colors = palette(mode);
  const { title, detail, meta, failed } = toolSummary(item);
  const result = item.diff ? undefined : item.tool?.resultPreview;
  const markColor = failed ? colors["status.error"] : colors["text.tertiary"];
  return (
    <View style={[styles.card, { backgroundColor: colors["bg.surface"] }]}>
      <View style={styles.row}>
        <View style={styles.mark}>
          {item.status === "streaming" ? (
            <ActivityBars color={colors["status.running"]} size={12} />
          ) : (
            <Icon name={failed ? "close" : "check"} color={markColor} size={13} />
          )}
        </View>
        <Text
          numberOfLines={1}
          style={[typography("bodyStrong"), styles.grow, { color: colors["text.primary"] }]}
        >
          {title}
        </Text>
        <Text
          style={[
            typography("chip"),
            { color: failed ? colors["danger.fg"] : colors["text.tertiary"] },
          ]}
        >
          {meta}
        </Text>
      </View>
      {detail || result || item.diff ? (
        <View style={styles.body}>
          {detail ? (
            <Text
              numberOfLines={1}
              style={[typography("codeSmall"), { color: colors["text.tertiary"] }]}
            >
              {detail}
            </Text>
          ) : null}
          {result ? (
            <Text
              numberOfLines={failed ? undefined : 2}
              style={[
                typography("codeSmall"),
                { color: failed ? colors["danger.fg"] : colors["text.secondary"] },
              ]}
            >
              {result}
            </Text>
          ) : null}
          {item.diff ? <DiffCard diff={item.diff} mode={mode} /> : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: tokens.radius.card,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 8,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  mark: {
    width: 16,
    alignItems: "center",
  },
  grow: {
    flex: 1,
  },
  body: {
    paddingLeft: 26,
    gap: 6,
  },
});
