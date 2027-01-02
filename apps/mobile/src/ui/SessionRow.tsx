import type { Session } from "@cockpit/protocol";
import { StyleSheet, Text, View } from "react-native";
import { palette } from "../theme/tokens.ts";
import { ActivityBars } from "./ActivityBars.tsx";
import { AgentBadge } from "./AgentBadge.tsx";
import { agentMeta, statusMeta, typography } from "./colors.ts";
import { sessionLine } from "./copy.ts";
import { PressableScale } from "./PressableScale.tsx";

export interface SessionRowProps {
  session: Session;
  timeLabel: string;
  onPress?: () => void;
  onLongPress?: () => void;
  mode?: "dark" | "light";
}

/** One session, two lines: what it is, then where and what it is doing. Time on the right. */
export function SessionRow(props: SessionRowProps) {
  const { session, timeLabel, onPress, onLongPress, mode = "dark" } = props;
  const colors = palette(mode);
  const line = sessionLine(session);
  const running = session.status === "running" || session.status === "connecting";
  const title = session.title || "Untitled session";
  return (
    <PressableScale
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityLabel={`${title}, ${agentMeta(session.agent).label}, ${statusMeta(session.status).label}, ${line}, ${timeLabel}`}
      style={styles.row}
    >
      <AgentBadge agent={session.agent} size={40} mode={mode} />
      <View style={styles.body}>
        <View style={styles.line}>
          <Text
            numberOfLines={1}
            style={[typography("bodyStrong"), styles.grow, { color: colors["text.primary"] }]}
          >
            {title}
          </Text>
          {running ? <ActivityBars color={colors["status.running"]} size={12} /> : null}
          <Text style={[typography("chip"), { color: colors["text.tertiary"] }]}>{timeLabel}</Text>
        </View>
        <View style={styles.line}>
          <Text
            numberOfLines={1}
            style={[
              typography("caption"),
              styles.grow,
              { color: session.error ? colors["danger.fg"] : colors["text.secondary"] },
            ]}
          >
            {line}
          </Text>
          {typeof session.costUsd === "number" ? (
            <Text style={[typography("chip"), { color: colors["text.tertiary"] }]}>
              ${session.costUsd.toFixed(2)}
            </Text>
          ) : null}
        </View>
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 68,
    paddingVertical: 12,
  },
  body: {
    flex: 1,
    gap: 2,
  },
  line: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  grow: {
    flex: 1,
  },
});
