import type { Session } from "@cockpit/protocol";
import { useRouter } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { palette } from "../theme/tokens.ts";
import { AgentBadge } from "./AgentBadge.tsx";
import { Button } from "./Button.tsx";
import { typography } from "./colors.ts";
import { Icon } from "./Icon.tsx";
import { PressableScale } from "./PressableScale.tsx";
import { StatusChip } from "./StatusChip.tsx";
import { useScreenInsets } from "./use-screen-insets.ts";

/** What the inbox knows about a real session, until PLAN.md M2-07 shows the conversation. */
export function SessionPreview({ session }: { session: Session }) {
  const router = useRouter();
  const insets = useScreenInsets();
  const colors = palette("dark");
  const { agent, title, status, cwd, lastLine, error, pendingApprovalId } = session;
  const soft = { color: colors["text.secondary"] };
  return (
    <View style={[styles.screen, { backgroundColor: colors["bg.canvas"], paddingTop: insets.top }]}>
      <PressableScale
        onPress={() => router.back()}
        accessibilityLabel="Back to inbox"
        style={styles.back}
      >
        <Icon name="back" color={colors["text.primary"]} size={19} />
      </PressableScale>
      <View style={styles.content}>
        <View style={styles.row}>
          <AgentBadge agent={agent} size={40} />
          <StatusChip status={status} />
        </View>
        <Text
          accessibilityRole="header"
          style={[typography("largeTitle"), { color: colors["text.primary"] }]}
        >
          {title || "Untitled session"}
        </Text>
        <Text style={[typography("codeSmall"), soft]}>{cwd}</Text>
        <Text
          style={[
            typography("body"),
            { color: error ? colors["danger.fg"] : colors["text.primary"] },
          ]}
        >
          {error ?? lastLine ?? "No activity yet"}
        </Text>
        {pendingApprovalId ? (
          <Button
            kind="signal"
            label="Review the request"
            onPress={() => router.push(`/approval/${pendingApprovalId}`)}
          />
        ) : null}
        <Text style={[typography("caption"), soft]}>
          The whole conversation and writing back come later.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  back: {
    width: 44,
    height: 44,
    marginLeft: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  content: {
    paddingHorizontal: 20,
    gap: 16,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
});
