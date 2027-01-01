import type { TimelineItem } from "@cockpit/protocol";
import { StyleSheet, Text, View } from "react-native";
import { palette, tokens } from "../theme/tokens.ts";
import { typography, withAlpha } from "./colors.ts";
import { DiffCard } from "./DiffCard.tsx";

const TOOL_ICON: Record<string, string> = {
  edit: "✎",
  read: "▤",
  bash: "⌘",
  search: "⌕",
  test: "✓",
  web: "◎",
  mcp: "⬡",
  plan: "▦",
  other: "•",
};

export function ToolCard({ item, mode = "dark" }: { item: TimelineItem; mode?: "dark" | "light" }) {
  const colors = palette(mode);
  const tool = item.tool;
  const icon = TOOL_ICON[tool?.name ?? "other"] ?? "•";
  const isError = item.status === "error" || tool?.isError;
  const running = item.status === "streaming";
  const accent = isError ? colors["status.error"] : colors["accent.pi"];
  const duration =
    typeof item.durationMs === "number"
      ? item.durationMs >= 1000
        ? `${(item.durationMs / 1000).toFixed(1)} s`
        : `${item.durationMs} ms`
      : running
        ? "running…"
        : "";
  return (
    <View style={styles.wrap}>
      <View
        style={[
          styles.card,
          {
            backgroundColor: colors["bg.surface"],
            borderColor: colors["border.hairline"],
          },
        ]}
      >
        <View
          style={[
            styles.iconBox,
            {
              backgroundColor: withAlpha(accent, 0.12),
              borderColor: withAlpha(accent, 0.25),
            },
          ]}
        >
          <Text style={{ color: accent, fontSize: 15 }}>{isError ? "!" : icon}</Text>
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
              style={[typography("caption"), { color: colors["text.secondary"] }]}
            >
              {tool.subtitle}
            </Text>
          ) : null}
        </View>
        <View style={styles.right}>
          {tool?.resultPreview && !isError ? (
            <View
              style={[
                styles.resultPill,
                {
                  backgroundColor: withAlpha(colors["status.done"], 0.12),
                  borderColor: withAlpha(colors["status.done"], 0.3),
                },
              ]}
            >
              <Text style={[typography("chip"), { color: colors["status.done"] }]}>
                {tool.resultPreview}
              </Text>
            </View>
          ) : null}
          <Text
            style={[
              typography("caption"),
              { color: isError ? colors["status.error"] : colors["text.tertiary"] },
            ]}
          >
            {isError ? "error" : duration}
          </Text>
        </View>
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
    gap: 8,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: tokens.radius.cardSmall,
    borderWidth: StyleSheet.hairlineWidth,
  },
  iconBox: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
  },
  body: {
    flex: 1,
    gap: 1,
  },
  right: {
    alignItems: "flex-end",
    gap: 3,
  },
  resultPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  diffWrap: {
    marginLeft: 42,
  },
});
