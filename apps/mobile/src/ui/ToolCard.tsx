import type { TimelineItem } from "@cockpit/protocol";
import { StyleSheet, Text, View } from "react-native";
import { palette } from "../theme/tokens.ts";
import { typography } from "./colors.ts";
import { DiffCard } from "./DiffCard.tsx";

const TOOL_TAG: Record<string, string> = {
  edit: "EDIT",
  read: "READ",
  bash: "BASH",
  search: "FIND",
  test: "TEST",
  web: "WEB",
  mcp: "MCP",
  plan: "PLAN",
  other: "TOOL",
};

export function ToolCard({ item, mode = "dark" }: { item: TimelineItem; mode?: "dark" | "light" }) {
  const colors = palette(mode);
  const tool = item.tool;
  const tag = TOOL_TAG[tool?.name ?? "other"] ?? "TOOL";
  const isError = item.status === "error" || tool?.isError;
  const running = item.status === "streaming";
  const accent = isError ? colors["status.error"] : colors["text.primary"];
  const duration =
    typeof item.durationMs === "number"
      ? item.durationMs >= 1000
        ? `${(item.durationMs / 1000).toFixed(1)}S`
        : `${item.durationMs}MS`
      : running
        ? "RUNNING…"
        : "";
  return (
    <View style={styles.wrap}>
      <View
        style={[
          styles.card,
          { backgroundColor: colors["bg.surface"], borderColor: colors["border.hairline"] },
        ]}
      >
        <View style={styles.headerRow}>
          <View style={[styles.tagBox, { borderColor: accent }]}>
            <Text style={[typography("chip"), { color: accent }]}>{tag}</Text>
          </View>
          <View style={styles.body}>
            <Text
              numberOfLines={1}
              style={[typography("bodyStrong"), { color: colors["text.primary"] }]}
            >
              {tool?.title ?? "Tool call"}
            </Text>
            {tool?.subtitle ? (
              <Text
                numberOfLines={1}
                style={[typography("chip"), { color: colors["text.secondary"] }]}
              >
                {tool.subtitle}
              </Text>
            ) : null}
          </View>
          <Text
            style={[
              typography("chip"),
              { color: isError ? colors["status.error"] : colors["text.tertiary"] },
            ]}
          >
            {isError ? "ERROR" : duration}
          </Text>
        </View>
        {tool?.resultPreview && !isError ? (
          <View style={[styles.resultRow, { borderTopColor: colors["border.hairline"] }]}>
            <Text style={[typography("chip"), { color: colors["text.tertiary"] }]}>RESULT</Text>
            <Text
              numberOfLines={1}
              style={[typography("chip"), { color: colors["status.needsYou"] }]}
            >
              {tool.resultPreview.toUpperCase()}
            </Text>
          </View>
        ) : null}
      </View>
      {item.diff ? (
        <View style={styles.diffWrap}>
          <DiffCard diff={item.diff} mode={mode} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 6,
  },
  card: {
    borderWidth: 1,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 10,
  },
  tagBox: {
    borderWidth: 1,
    paddingHorizontal: 5,
    paddingVertical: 3,
  },
  body: {
    flex: 1,
    gap: 1,
  },
  resultRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  diffWrap: {},
});
