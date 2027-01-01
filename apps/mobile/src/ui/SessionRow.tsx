import type { Session } from "@cockpit/protocol";
import { StyleSheet, Text, View } from "react-native";
import { palette } from "../theme/tokens.ts";
import { AgentBadge } from "./AgentBadge.tsx";
import { Card } from "./Card.tsx";
import { typography } from "./colors.ts";
import { StatusChip } from "./StatusChip.tsx";

export interface SessionRowProps {
  session: Session;
  timeLabel: string;
  onPress?: () => void;
  mode?: "dark" | "light";
}

export function SessionRow({ session, timeLabel, onPress, mode = "dark" }: SessionRowProps) {
  const colors = palette(mode);
  const statusLine = session.pendingApprovalId
    ? "Waiting for approval"
    : (session.lastLine ?? session.error ?? "No activity yet");
  const meta = [session.repo?.name, timeLabel].filter(Boolean).join(" · ");
  return (
    <Card
      mode={mode}
      onPress={onPress}
      accessibilityLabel={`${session.agent} session in ${session.repo?.name ?? session.cwd}, ${statusLine}`}
      style={styles.row}
    >
      <AgentBadge agent={session.agent} size={28} mode={mode} live={session.status === "running"} />
      <View style={styles.body}>
        <Text style={[styles.title, typography("bodyStrong"), { color: colors["text.primary"] }]} numberOfLines={1}>
          {session.title || "Untitled session"}
        </Text>
        <Text style={[styles.status, typography("caption"), { color: colors["text.secondary"] }]} numberOfLines={1}>
          {statusLine}
        </Text>
        <Text style={[styles.meta, typography("caption"), { color: colors["text.tertiary"] }]} numberOfLines={1}>
          {meta}
        </Text>
      </View>
      <StatusChip status={session.status} mode={mode} />
    </Card>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    paddingVertical: 14,
  },
  body: {
    flex: 1,
    gap: 2,
  },
  title: {
    marginBottom: 1,
  },
  status: {
    marginBottom: 1,
  },
  meta: {},
});
