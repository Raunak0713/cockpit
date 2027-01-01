import type { Session } from "@cockpit/protocol";
import { StyleSheet, Text, View } from "react-native";
import { palette, tokens } from "../theme/tokens.ts";
import { AgentBadge } from "./AgentBadge.tsx";
import { Card } from "./Card.tsx";
import { agentMeta, typography } from "./colors.ts";
import { PressableScale } from "./PressableScale.tsx";
import { StatusChip } from "./StatusChip.tsx";

export interface SessionRowProps {
  session: Session;
  timeLabel: string;
  onPress?: () => void;
  mode?: "dark" | "light";
}

export function SessionRow({ session, timeLabel, onPress, mode = "dark" }: SessionRowProps) {
  const colors = palette(mode);
  const accent = colors[agentMeta(session.agent).accentKey];
  const statusLine = session.pendingApprovalId
    ? "Waiting for approval"
    : (session.lastLine ?? session.error ?? "No activity yet");
  return (
    <PressableScale
      onPress={onPress}
      accessibilityLabel={`${session.agent} session in ${session.repo?.name ?? session.cwd}, ${statusLine}`}
    >
      <Card accentColor={accent} mode={mode} style={styles.card}>
        <View style={styles.row}>
          <AgentBadge
            agent={session.agent}
            size={28}
            mode={mode}
            live={session.status === "running" || session.status === "needs_you"}
          />
          <View style={styles.body}>
            <Text
              style={[styles.title, typography("bodyStrong"), { color: colors["text.primary"] }]}
              numberOfLines={1}
            >
              {session.title || "Untitled session"}
            </Text>
            <Text
              style={[styles.status, typography("caption"), { color: colors["text.secondary"] }]}
              numberOfLines={1}
            >
              {statusLine}
            </Text>
            <View style={styles.metaRow}>
              <View
                style={[
                  styles.repoPill,
                  { backgroundColor: colors["bg.surface2"], borderColor: colors["border.hairline"] },
                ]}
              >
                <Text style={[typography("chip"), { color: colors["text.tertiary"] }]}>
                  {session.repo?.name ?? "repo"}
                </Text>
              </View>
              <Text style={[typography("caption"), { color: colors["text.tertiary"] }]}>
                {timeLabel}
              </Text>
              {typeof session.costUsd === "number" ? (
                <Text style={[typography("caption"), { color: colors["text.tertiary"] }]}>
                  ${session.costUsd.toFixed(2)}
                </Text>
              ) : null}
            </View>
          </View>
          <View style={styles.right}>
            <StatusChip status={session.status} mode={mode} />
            <Text style={[typography("title2"), styles.chevron, { color: colors["text.tertiary"] }]}>
              ›
            </Text>
          </View>
        </View>
      </Card>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: {
    paddingVertical: 14,
    borderRadius: tokens.radius.card,
  },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  body: {
    flex: 1,
    gap: 3,
  },
  title: {
    marginBottom: 1,
  },
  status: {
    marginBottom: 2,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  repoPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  right: {
    alignItems: "flex-end",
    gap: 6,
  },
  chevron: {
    marginTop: -2,
  },
});
