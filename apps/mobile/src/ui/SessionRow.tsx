import type { Session } from "@cockpit/protocol";
import { StyleSheet, Text, View } from "react-native";
import { palette } from "../theme/tokens.ts";
import { AgentBadge } from "./AgentBadge.tsx";
import { agentMeta, typography } from "./colors.ts";
import { PressableScale } from "./PressableScale.tsx";
import { StatusChip } from "./StatusChip.tsx";

export interface SessionRowProps {
  session: Session;
  timeLabel: string;
  index?: string;
  onPress?: () => void;
  mode?: "dark" | "light";
}

/** Rule-separated queue row with mono index/code tags. */
export function SessionRow({ session, timeLabel, index, onPress, mode = "dark" }: SessionRowProps) {
  const colors = palette(mode);
  const accent = colors[agentMeta(session.agent).accentKey];
  const statusLine = session.pendingApprovalId
    ? "Waiting for approval"
    : (session.lastLine ?? session.error ?? "No activity yet");
  return (
    <PressableScale
      onPress={onPress}
      accessibilityLabel={`${session.agent} session in ${session.repo?.name ?? session.cwd}, ${statusLine}`}
      style={[styles.row, { borderBottomColor: colors["border.hairline"] }]}
    >
      <Text style={[styles.index, typography("chip"), { color: colors["text.tertiary"] }]}>
        {index ?? ""}
      </Text>
      <AgentBadge
        agent={session.agent}
        size={28}
        mode={mode}
        live={session.status === "running" || session.status === "needs_you"}
      />
      <View style={styles.body}>
        <Text numberOfLines={1} style={[styles.title, typography("bodyStrong"), { color: colors["text.primary"] }]}>
          {session.title || "Untitled session"}
        </Text>
        <Text numberOfLines={1} style={[styles.sub, typography("caption"), { color: colors["text.secondary"] }]}>
          {statusLine}
        </Text>
        <View style={styles.metaRow}>
          <Text style={[typography("chip"), { color: accent }]}>
            [{session.agent.toUpperCase()}]
          </Text>
          <Text
            numberOfLines={1}
            style={[styles.metaText, typography("chip"), { color: colors["text.tertiary"] }]}
          >
            {session.repo?.name ?? "repo"} / {timeLabel}
          </Text>
        </View>
      </View>
      <View style={styles.right}>
        <StatusChip status={session.status} mode={mode} />
        {typeof session.costUsd === "number" ? (
          <Text style={[typography("chip"), { color: colors["text.tertiary"] }]}>
            ${session.costUsd.toFixed(2)}
          </Text>
        ) : null}
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 14,
    paddingHorizontal: 2,
    borderBottomWidth: 1,
  },
  index: {
    width: 18,
  },
  body: {
    flex: 1,
    gap: 2,
  },
  title: {},
  sub: {},
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 2,
  },
  metaText: {
    flexShrink: 1,
  },
  right: {
    alignItems: "flex-end",
    gap: 4,
  },
});
