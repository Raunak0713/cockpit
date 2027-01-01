import type { Approval, Session } from "@cockpit/protocol";
import { StyleSheet, Text, View } from "react-native";
import { palette, tokens } from "../theme/tokens.ts";
import { AgentBadge } from "./AgentBadge.tsx";
import { Card } from "./Card.tsx";
import { typography, withAlpha } from "./colors.ts";
import { PressableScale } from "./PressableScale.tsx";
import { RiskChip } from "./RiskChip.tsx";

export interface NeedsYouCardProps {
  approval: Approval;
  session?: Session;
  timeLabel?: string;
  mode?: "dark" | "light";
  onOpen?: () => void;
  onAllow?: () => void;
  onDeny?: () => void;
}

export function NeedsYouCard({
  approval,
  session,
  timeLabel = "now",
  mode = "dark",
  onOpen,
  onAllow,
  onDeny,
}: NeedsYouCardProps) {
  const colors = palette(mode);
  const repoName = session?.repo?.name ?? "repo";
  const amber = colors["status.needsYou"];
  return (
    <Card accentColor={amber} mode={mode} style={styles.card}>
      <View
        pointerEvents="none"
        style={[styles.cornerGlow, { backgroundColor: withAlpha(amber, 0.14) }]}
      />
      <View style={styles.topRow}>
        <AgentBadge agent={approval.agent} size={28} mode={mode} live />
        <View style={styles.topMeta}>
          <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
            {approval.agent} · {repoName}
          </Text>
          <Text style={[typography("caption"), { color: colors["text.tertiary"] }]}>
            {timeLabel}
          </Text>
        </View>
        <View style={[styles.actionPill, { backgroundColor: withAlpha(amber, 0.16), borderColor: withAlpha(amber, 0.36) }]}>
          <View style={[styles.actionDot, { backgroundColor: amber }]} />
          <Text style={[typography("chip"), { color: amber }]}>NEEDS YOU</Text>
        </View>
      </View>

      <PressableScale onPress={onOpen} accessibilityLabel={`Open approval ${approval.title}`}>
        <Text style={[styles.title, typography("title2"), { color: colors["text.primary"] }]}>
          {approval.title}
        </Text>
        {approval.command ? (
          <View
            style={[
              styles.commandBox,
              { backgroundColor: colors["bg.surface2"], borderColor: colors["border.hairline"] },
            ]}
          >
            <Text style={[styles.shellLabel, typography("chip"), { color: colors["text.tertiary"] }]}>
              SHELL
            </Text>
            <Text
              numberOfLines={1}
              style={[typography("code"), { color: colors["text.primary"] }]}
            >
              {approval.command}
            </Text>
          </View>
        ) : null}
      </PressableScale>

      {approval.risk.length > 0 ? (
        <View style={styles.riskRow}>
          {approval.risk.map((risk) => (
            <RiskChip key={risk} risk={risk} mode={mode} />
          ))}
          <Text style={[typography("caption"), { color: colors["text.tertiary"], marginLeft: "auto" }]}>
            tap to review
          </Text>
        </View>
      ) : null}

      <View style={styles.actions}>
        <PressableScale
          onPress={onAllow}
          accessibilityLabel="Allow once"
          style={[styles.allow, { backgroundColor: colors["primary.bg"] }]}
        >
          <Text style={[typography("button"), { color: colors["primary.fg"] }]}>✓ Allow once</Text>
        </PressableScale>
        <PressableScale
          onPress={onDeny}
          accessibilityLabel="Deny"
          style={[
            styles.deny,
            { backgroundColor: withAlpha(colors["danger.fg"], 0.1), borderColor: colors["danger.border"] },
          ]}
        >
          <Text style={[typography("button"), { color: colors["danger.fg"] }]}>Deny</Text>
        </PressableScale>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 12,
    padding: 16,
    borderRadius: 22,
  },
  cornerGlow: {
    position: "absolute",
    right: -40,
    top: -60,
    width: 180,
    height: 180,
    borderRadius: 999,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  topMeta: {
    flex: 1,
    gap: 1,
  },
  actionPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  actionDot: {
    width: 5,
    height: 5,
    borderRadius: 999,
  },
  title: {
    marginTop: 2,
    marginBottom: 8,
  },
  commandBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: tokens.radius.cardSmall,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  shellLabel: {
    letterSpacing: 1,
  },
  riskRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  actions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 2,
  },
  allow: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  deny: {
    height: 46,
    paddingHorizontal: 22,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
  },
});
