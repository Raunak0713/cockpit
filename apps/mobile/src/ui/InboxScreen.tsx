import type { Approval, ApprovalDecision } from "@cockpit/protocol";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { palette, tokens } from "../theme/tokens.ts";
import { buildMockEvents } from "../state/mock.ts";
import {
  applyEvent,
  applyEvents,
  inboxSections,
  initialState,
  pendingApprovalForSession,
} from "../state/reducer.ts";
import { typography } from "./colors.ts";
import { NeedsYouCard } from "./NeedsYouCard.tsx";
import { SessionRow } from "./SessionRow.tsx";

export function InboxScreen() {
  const router = useRouter();
  const colors = palette("dark");
  const initial = useMemo(
    () => applyEvents(initialState(), buildMockEvents().slice(0, 7)),
    [],
  );
  const [state, setState] = useState(initial);
  const sections = inboxSections(state);

  const resolve = (approval: Approval, decision: ApprovalDecision) => {
    setState((prev) => {
      const seq = prev.lastSeq + 1;
      const resolved = applyEvent(prev, {
        seq,
        type: "approval_resolved",
        approvalId: approval.id,
        sessionId: approval.sessionId,
        resolution: { decision, by: "phone", at: Date.now() },
      });
      return applyEvent(resolved, {
        seq: seq + 1,
        type: "session_status",
        sessionId: approval.sessionId,
        status: "running",
        lastLine: decision === "deny" ? "Denied — agent notified" : "Running migrations…",
      });
    });
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors["bg.canvas"] }]}>
      <View style={styles.header}>
        <View>
          <Text style={[typography("largeTitle"), { color: colors["text.primary"] }]}>Cockpit</Text>
          <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
            pi · Codex · Claude
          </Text>
        </View>
        <View style={styles.headerRight}>
          <View style={styles.connectedRow}>
            <View style={[styles.connectedDot, { backgroundColor: colors["status.done"] }]} />
            <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
              Connected
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open Design Lab"
            onPress={() => router.push("/design")}
          >
            <Text style={[typography("chip"), { color: colors["accent.codex"] }]}>Design</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.sectionLabel, typography("caption"), { color: colors["text.tertiary"] }]}>
          NEEDS YOU ({sections.needsYou.length})
        </Text>
        {sections.needsYou.map((session) => {
          const approval = pendingApprovalForSession(state, session.id);
          if (!approval) return null;
          return (
            <NeedsYouCard
              key={approval.id}
              approval={approval}
              session={session}
              onOpen={() => router.push(`/approval/${approval.id}`)}
              onAllow={() => resolve(approval, "allow_once")}
              onDeny={() => resolve(approval, "deny")}
            />
          );
        })}

        <Text style={[styles.sectionLabel, typography("caption"), { color: colors["text.tertiary"] }]}>
          RUNNING ({sections.running.length})
        </Text>
        {sections.running.map((session) => (
          <SessionRow
            key={session.id}
            session={session}
            timeLabel="0:42"
            onPress={() => router.push(`/session/${session.id}`)}
          />
        ))}

        <Text style={[styles.sectionLabel, typography("caption"), { color: colors["text.tertiary"] }]}>
          RECENT
        </Text>
        {sections.recent.map((session) => (
          <SessionRow
            key={session.id}
            session={session}
            timeLabel="2h ago"
            onPress={() => router.push(`/session/${session.id}`)}
          />
        ))}
      </ScrollView>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="New session"
        onPress={() => router.push("/new-session")}
        style={[styles.fab, { backgroundColor: colors["primary.bg"] }]}
      >
        <Text style={[styles.fabGlyph, { color: colors["primary.fg"] }]}>+</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    paddingTop: 64,
  },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
  },
  headerRight: {
    alignItems: "flex-end",
    gap: 4,
  },
  connectedRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  connectedDot: {
    width: 7,
    height: 7,
    borderRadius: 999,
  },
  content: {
    paddingHorizontal: 16,
    paddingBottom: 120,
    gap: 10,
  },
  sectionLabel: {
    letterSpacing: 0.8,
    marginTop: 12,
  },
  fab: {
    position: "absolute",
    right: 20,
    bottom: 36,
    width: 56,
    height: 56,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  fabGlyph: {
    fontSize: 30,
    lineHeight: 34,
    fontWeight: "500",
  },
});
