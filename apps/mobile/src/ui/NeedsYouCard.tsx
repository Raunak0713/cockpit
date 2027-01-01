import type { Approval, Session } from "@cockpit/protocol";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { palette, tokens } from "../theme/tokens.ts";
import { AgentBadge } from "./AgentBadge.tsx";
import { Card } from "./Card.tsx";
import { typography } from "./colors.ts";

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
  return (
    <Card accentColor={colors["status.needsYou"]} mode={mode} style={styles.card}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Open approval ${approval.title}`} onPress={onOpen}>
        <View style={styles.topRow}>
          <AgentBadge agent={approval.agent} size={20} mode={mode} />
          <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
            {approval.agent} · {repoName}
          </Text>
          <Text style={[typography("caption"), { color: colors["text.tertiary"] }]}>{timeLabel}</Text>
        </View>
        <Text style={[typography("bodyStrong"), styles.title, { color: colors["text.primary"] }]}>
          {approval.title}
        </Text>
        {approval.command ? (
          <View
            style={[
              styles.command,
              { backgroundColor: colors["bg.surface2"], borderColor: colors["border.hairline"] },
            ]}
          >
            <Text
              numberOfLines={1}
              style={[typography("code"), { color: colors["text.primary"] }]}
            >
              {approval.command}
            </Text>
          </View>
        ) : null}
      </Pressable>
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Allow once"
          onPress={onAllow}
          style={[styles.allow, { backgroundColor: colors["primary.bg"] }]}
        >
          <Text style={[typography("chip"), { color: colors["primary.fg"] }]}>Allow once</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Deny"
          onPress={onDeny}
          style={[
            styles.deny,
            { backgroundColor: colors["danger.bg"], borderColor: colors["danger.border"] },
          ]}
        >
          <Text style={[typography("chip"), { color: colors["danger.fg"] }]}>Deny</Text>
        </Pressable>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 10,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  title: {
    marginTop: 8,
    marginBottom: 6,
  },
  command: {
    borderRadius: tokens.radius.cardSmall,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  actions: {
    flexDirection: "row",
    gap: 8,
  },
  allow: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
  },
  deny: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
