import type { Approval, Session } from "@cockpit/protocol";
import { StyleSheet, Text, View } from "react-native";
import type { Answer } from "../state/live.ts";
import { palette, tokens } from "../theme/tokens.ts";
import { AgentLogo } from "./AgentLogo.tsx";
import { Button } from "./Button.tsx";
import { typography, withAlpha } from "./colors.ts";
import { askText, isHighRisk, needsValue, openLabel, riskText, sortedRisks } from "./copy.ts";
import { Icon } from "./Icon.tsx";
import { PressableScale } from "./PressableScale.tsx";

export interface NeedsYouCardProps {
  approval: Approval;
  session?: Session;
  timeLabel?: string;
  /** The answer that was given here, until the Mac confirms it. */
  answer?: Answer;
  mode?: "dark" | "light";
  onOpen?: () => void;
  onAllow?: () => void;
  onDeny?: () => void;
}

/** The one loud object in the app. High-risk requests can only be opened from here, not allowed. */
export function NeedsYouCard({
  approval,
  session,
  timeLabel = "now",
  answer,
  mode = "dark",
  onOpen,
  onAllow,
  onDeny,
}: NeedsYouCardProps) {
  const colors = palette(mode);
  const lime = colors["status.needsYou"];
  const ink = colors["text.onPrimary"];
  const soft = withAlpha(ink, 0.78);
  const repoName = session?.repo?.name;
  const [topRisk] = sortedRisks(approval);
  const highRisk = isHighRisk(approval);
  const isSending = answer?.isSending === true;
  return (
    <View style={[styles.card, { backgroundColor: lime }]}>
      <PressableScale
        onPress={onOpen}
        accessibilityLabel={`Review: ${approval.title}`}
        style={styles.open}
      >
        <View style={styles.topRow}>
          <View style={[styles.logo, { backgroundColor: ink }]}>
            <AgentLogo agent={approval.agent} size={15} />
          </View>
          <Text numberOfLines={1} style={[typography("caption"), styles.grow, { color: soft }]}>
            {askText(approval)}
            {repoName ? ` in ${repoName}` : ""}
          </Text>
          <Text style={[typography("chip"), { color: soft }]}>{timeLabel}</Text>
        </View>
        <Text style={[styles.title, { color: ink }]}>{approval.title}</Text>
        {approval.command ? (
          <View style={[styles.command, { backgroundColor: ink }]}>
            <Text numberOfLines={2} style={[typography("code"), styles.grow, { color: lime }]}>
              {approval.command}
            </Text>
            <Icon name="forward" color={withAlpha(lime, 0.7)} size={13} />
          </View>
        ) : null}
        {topRisk ? (
          <Text
            style={[
              typography("caption"),
              { color: highRisk ? ink : soft, fontWeight: highRisk ? "700" : "400" },
            ]}
          >
            {riskText(topRisk)}
          </Text>
        ) : null}
      </PressableScale>
      {answer?.problem ? (
        <Text accessibilityRole="alert" style={[typography("bodyStrong"), { color: ink }]}>
          {answer.problem}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Button
          kind="inkOutline"
          label="Deny"
          onPress={onDeny}
          disabled={isSending}
          outerStyle={styles.deny}
          mode={mode}
        />
        {highRisk || needsValue(approval) ? (
          <Button
            kind="ink"
            label={isSending ? "Sending…" : openLabel(approval)}
            onPress={onOpen}
            disabled={isSending}
            outerStyle={styles.grow}
            mode={mode}
          />
        ) : (
          <Button
            kind="ink"
            label={isSending ? "Sending…" : "Allow once"}
            onPress={onAllow}
            disabled={isSending}
            outerStyle={styles.grow}
            mode={mode}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: tokens.radius.sheet,
    padding: 16,
    gap: 16,
  },
  open: {
    gap: 10,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  logo: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  grow: {
    flex: 1,
  },
  title: {
    fontSize: 26,
    lineHeight: 31,
    fontWeight: "800",
    letterSpacing: -0.7,
  },
  command: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: tokens.radius.card,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  actions: {
    flexDirection: "row",
    gap: 8,
  },
  deny: {
    width: 104,
  },
});
