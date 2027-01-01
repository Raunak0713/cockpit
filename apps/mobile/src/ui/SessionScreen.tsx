import type { Approval, ApprovalDecision } from "@cockpit/protocol";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { palette, tokens } from "../theme/tokens.ts";
import { buildMockLiveSessionEvents } from "../state/mock.ts";
import {
  applyEvent,
  applyEvents,
  initialState,
  pendingApprovalForSession,
  sessionItems,
} from "../state/reducer.ts";
import { AgentBadge } from "./AgentBadge.tsx";
import { ApprovalSheet } from "./ApprovalSheet.tsx";
import { Composer } from "./Composer.tsx";
import { MessageBubble } from "./MessageBubble.tsx";
import { StatusChip } from "./StatusChip.tsx";
import { ThinkingDisclosure } from "./ThinkingDisclosure.tsx";
import { ToolCard } from "./ToolCard.tsx";
import { typography, withAlpha } from "./colors.ts";

export function SessionScreen({ id }: { id: string }) {
  const router = useRouter();
  const colors = palette("dark");
  const initial = useMemo(() => applyEvents(initialState(), buildMockLiveSessionEvents()), []);
  const [state, setState] = useState(initial);
  const [sheetOpen, setSheetOpen] = useState(false);
  const session = state.sessions[id] ?? state.sessions.s_pi_migrate;
  if (!session) {
    return (
      <View style={[styles.screen, styles.center, { backgroundColor: colors["bg.canvas"] }]}>
        <Text style={[typography("body"), { color: colors["text.secondary"] }]}>
          Session not found
        </Text>
      </View>
    );
  }
  const items = sessionItems(state, session.id);
  const approval = pendingApprovalForSession(state, session.id);

  const resolve = (decision: ApprovalDecision, message?: string) => {
    if (!approval) return;
    setState((prev) => {
      const seq = prev.lastSeq + 1;
      const resolved = applyEvent(prev, {
        seq,
        type: "approval_resolved",
        approvalId: approval.id,
        sessionId: approval.sessionId,
        resolution: { decision, by: "phone", at: Date.now(), message },
      });
      return applyEvent(resolved, {
        seq: seq + 1,
        type: "session_status",
        sessionId: approval.sessionId,
        status: "running",
        lastLine: decision === "deny" ? "Denied — agent notified" : "Running migrations…",
      });
    });
    setSheetOpen(false);
  };

  const running = session.status === "running";

  return (
    <View style={[styles.screen, { backgroundColor: colors["bg.canvas"] }]}>
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to inbox"
            onPress={() => router.back()}
            style={styles.back}
          >
            <Text style={[typography("title2"), { color: colors["text.primary"] }]}>‹</Text>
          </Pressable>
          <AgentBadge agent={session.agent} size={28} live={running} />
          <Text style={[typography("caption"), styles.repo, { color: colors["text.secondary"] }]}>
            {session.repo?.name ?? "repo"}
          </Text>
          <StatusChip status={session.status} />
        </View>
        <Text style={[typography("title2"), { color: colors["text.primary"] }]} numberOfLines={1}>
          {session.title}
        </Text>
        <Text style={[typography("caption"), { color: colors["text.tertiary"] }]}>
          {session.modelDisplay ?? session.model ?? "default model"}
          {session.thinking ? ` · thinking ${session.thinking}` : ""}
          {typeof session.contextPct === "number" ? ` · ${session.contextPct}% ctx` : ""}
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.timeline}>
        {items.map((item) => {
          if (item.kind === "user_message") {
            return <MessageBubble key={item.id} role="user" text={item.text ?? ""} />;
          }
          if (item.kind === "assistant_text") {
            return (
              <MessageBubble
                key={item.id}
                role="assistant"
                text={item.text ?? ""}
                streaming={item.status === "streaming"}
              />
            );
          }
          if (item.kind === "thinking") {
            return (
              <ThinkingDisclosure key={item.id} text={item.text} durationMs={item.durationMs} />
            );
          }
          if (item.kind === "tool_call" || item.kind === "diff") {
            return <ToolCard key={item.id} item={item} />;
          }
          if (item.kind === "turn_summary" || item.kind === "notice") {
            return (
              <MessageBubble
                key={item.id}
                role="system"
                text={item.notice?.text ?? "Completed"}
              />
            );
          }
          return null;
        })}
      </ScrollView>

      {approval ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Needs approval: ${approval.title}`}
          onPress={() => setSheetOpen(true)}
          style={[
            styles.stickyApproval,
            {
              backgroundColor: colors["bg.surface3"],
              borderColor: withAlpha(colors["status.needsYou"], 0.5),
            },
          ]}
        >
          <View style={styles.stickyHeader}>
            <Text style={[typography("bodyStrong"), { color: colors["text.primary"] }]}>
              ⚠ {approval.title}
            </Text>
            <Text style={[typography("caption"), { color: colors["status.needsYou"] }]}>
              Needs you
            </Text>
          </View>
          {approval.command ? (
            <Text
              numberOfLines={1}
              style={[typography("code"), { color: colors["text.secondary"] }]}
            >
              {approval.command}
            </Text>
          ) : null}
          <View style={styles.stickyActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Allow once"
              onPress={() => resolve("allow_once")}
              style={[styles.smallPrimary, { backgroundColor: colors["primary.bg"] }]}
            >
              <Text style={[typography("chip"), { color: colors["primary.fg"] }]}>Allow once</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Deny"
              onPress={() => resolve("deny")}
              style={[
                styles.smallDeny,
                { backgroundColor: colors["danger.bg"], borderColor: colors["danger.border"] },
              ]}
            >
              <Text style={[typography("chip"), { color: colors["danger.fg"] }]}>Deny</Text>
            </Pressable>
          </View>
        </Pressable>
      ) : null}

      <Composer agent={session.agent} running={running} />

      {sheetOpen && approval ? (
        <View style={styles.sheetOverlay}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss approval sheet"
            style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]}
            onPress={() => setSheetOpen(false)}
          />
          <View style={styles.sheetHolder}>
            <ApprovalSheet approval={approval} onResolve={resolve} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    paddingTop: 64,
  },
  center: {
    alignItems: "center",
    justifyContent: "center",
  },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 10,
    gap: 4,
  },
  headerTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  back: {
    paddingRight: 4,
    paddingBottom: 2,
  },
  repo: {
    flex: 1,
  },
  timeline: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 14,
    paddingBottom: 24,
  },
  stickyApproval: {
    marginHorizontal: 12,
    marginBottom: 8,
    borderRadius: tokens.radius.cardSmall,
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  stickyHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  stickyActions: {
    flexDirection: "row",
    gap: 8,
  },
  smallPrimary: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
  },
  smallDeny: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  sheetOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: "flex-end",
  },
  sheetHolder: {
    width: "100%",
  },
});
