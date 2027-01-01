import type { Approval, Session } from "@cockpit/protocol";
import { StyleSheet, Text, View } from "react-native";
import { palette } from "../theme/tokens.ts";
import { agentMeta, typography, withAlpha } from "./colors.ts";
import { PressableScale } from "./PressableScale.tsx";

export interface NeedsYouCardProps {
  approval: Approval;
  session?: Session;
  timeLabel?: string;
  mode?: "dark" | "light";
  onOpen?: () => void;
  onAllow?: () => void;
  onDeny?: () => void;
}

/** Acid signal ticket: the single loud object on the queue screen. */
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
  const bg = colors["status.needsYou"];
  const ink = colors["primary.fg"];
  const repoName = session?.repo?.name ?? "repo";
  const glyph = agentMeta(approval.agent).glyph;
  return (
    <View style={[styles.ticket, { backgroundColor: bg, borderColor: ink }]}>
      <View style={styles.topRow}>
        <View style={[styles.agentTag, { borderColor: ink }]}>
          <Text style={[styles.agentGlyph, { color: ink }]}>{glyph}</Text>
        </View>
        <Text style={[typography("chip"), { color: withAlpha(ink, 0.72) }]}>
          {repoName} / {timeLabel}
        </Text>
        <View style={styles.spacer} />
        <View style={[styles.actionTag, { backgroundColor: ink }]}>
          <Text style={[typography("chip"), { color: bg }]}>NEEDS YOU</Text>
        </View>
      </View>

      <PressableScale onPress={onOpen} accessibilityLabel={`Open approval ${approval.title}`}>
        <Text style={[styles.title, { color: ink }]}>{approval.title}</Text>
        {approval.command ? (
          <View style={[styles.commandBox, { backgroundColor: ink }]}>
            <Text style={[typography("chip"), { color: withAlpha(bg, 0.85) }]}>$</Text>
            <Text numberOfLines={1} style={[styles.command, typography("code"), { color: bg }]}>
              {approval.command}
            </Text>
          </View>
        ) : null}
      </PressableScale>

      <View style={styles.metaRow}>
        {approval.risk.map((risk) => (
          <View key={risk} style={[styles.riskTag, { borderColor: withAlpha(ink, 0.4) }]}>
            <Text style={[typography("chip"), { color: ink }]}>
              [{risk.replaceAll("_", " ").toUpperCase()}]
            </Text>
          </View>
        ))}
        <Text style={[typography("chip"), styles.reviewHint, { color: withAlpha(ink, 0.65) }]}>
          TAP TO REVIEW
        </Text>
      </View>

      <View style={styles.actions}>
        <PressableScale
          onPress={onAllow}
          accessibilityLabel="Allow once"
          outerStyle={styles.actionOuter}
          style={[styles.allow, { backgroundColor: ink }]}
        >
          <Text style={[typography("chip"), styles.buttonText, { color: bg }]}>ALLOW ONCE</Text>
        </PressableScale>
        <PressableScale
          onPress={onDeny}
          accessibilityLabel="Deny"
          outerStyle={styles.denyOuter}
          style={[styles.deny, { borderColor: ink }]}
        >
          <Text style={[typography("chip"), styles.buttonText, { color: ink }]}>DENY</Text>
        </PressableScale>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ticket: {
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  agentTag: {
    borderWidth: 1,
    width: 22,
    height: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  agentGlyph: {
    fontSize: 12,
    fontWeight: "700",
  },
  actionTag: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  spacer: {
    flex: 1,
  },
  title: {
    fontSize: 24,
    lineHeight: 28,
    fontWeight: "800",
    letterSpacing: -0.5,
    marginBottom: 10,
    marginTop: 2,
  },
  commandBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  command: {
    flex: 1,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
  },
  riskTag: {
    borderWidth: 1,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  reviewHint: {
    marginLeft: "auto",
  },
  actions: {
    flexDirection: "row",
    gap: 8,
  },
  actionOuter: {
    flex: 1,
  },
  denyOuter: {
    width: 96,
  },
  allow: {
    height: 42,
    alignItems: "center",
    justifyContent: "center",
  },
  deny: {
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  buttonText: {
    letterSpacing: 1.2,
  },
});
