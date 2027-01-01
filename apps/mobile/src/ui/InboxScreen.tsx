import type { AgentKind, Approval, ApprovalDecision } from "@cockpit/protocol";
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
import { AmbientBackground } from "./AmbientBackground.tsx";
import { CockpitMark } from "./CockpitMark.tsx";
import { typography, withAlpha } from "./colors.ts";
import { NeedsYouCard } from "./NeedsYouCard.tsx";
import { PressableScale } from "./PressableScale.tsx";
import { SectionHeader } from "./SectionHeader.tsx";
import { SessionRow } from "./SessionRow.tsx";

const AGENT_FILTERS: Array<{ key: AgentKind | "all"; label: string }> = [
  { key: "all", label: "All" },
  { key: "pi", label: "pi" },
  { key: "codex", label: "Codex" },
  { key: "claude", label: "Claude" },
];

export function InboxScreen() {
  const router = useRouter();
  const colors = palette("dark");
  const initial = useMemo(() => applyEvents(initialState(), buildMockEvents().slice(0, 7)), []);
  const [state, setState] = useState(initial);
  const [filter, setFilter] = useState<AgentKind | "all">("all");
  const allSections = inboxSections(state);
  const sections =
    filter === "all"
      ? allSections
      : {
          needsYou: allSections.needsYou.filter((s) => s.agent === filter),
          running: allSections.running.filter((s) => s.agent === filter),
          recent: allSections.recent.filter((s) => s.agent === filter),
        };
  const totalSessions = Object.keys(state.sessions).length;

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
      <AmbientBackground />
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <CockpitMark size={34} />
          <View>
            <Text style={[styles.brand, typography("largeTitle"), { color: colors["text.primary"] }]}>
              Cockpit
            </Text>
            <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
              pi · Codex · Claude · private mesh
            </Text>
          </View>
        </View>
        <View style={styles.headerRight}>
          <View
            style={[
              styles.livePill,
              { backgroundColor: withAlpha(colors["status.done"], 0.12), borderColor: withAlpha(colors["status.done"], 0.3) },
            ]}
          >
            <View style={[styles.liveDot, { backgroundColor: colors["status.done"] }]} />
            <Text style={[typography("chip"), { color: colors["status.done"] }]}>LIVE</Text>
          </View>
          <PressableScale onPress={() => router.push("/design")} accessibilityLabel="Open Design Lab">
            <Text style={[typography("chip"), { color: colors["accent.codex"] }]}>Design</Text>
          </PressableScale>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View
          style={[
            styles.summaryStrip,
            { backgroundColor: colors["bg.surface"], borderColor: colors["border.hairline"] },
          ]}
        >
          <View style={styles.summaryCell}>
            <Text style={[styles.summaryValue, typography("title2"), { color: colors["status.needsYou"] }]}>
              {allSections.needsYou.length}
            </Text>
            <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>Needs you</Text>
          </View>
          <View style={[styles.summaryDivider, { backgroundColor: colors["border.hairline"] }]} />
          <View style={styles.summaryCell}>
            <Text style={[styles.summaryValue, typography("title2"), { color: colors["status.running"] }]}>
              {allSections.running.length}
            </Text>
            <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>Running</Text>
          </View>
          <View style={[styles.summaryDivider, { backgroundColor: colors["border.hairline"] }]} />
          <View style={styles.summaryCell}>
            <Text style={[styles.summaryValue, typography("title2"), { color: colors["text.primary"] }]}>
              {totalSessions}
            </Text>
            <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>Sessions</Text>
          </View>
          <View style={[styles.summaryDivider, { backgroundColor: colors["border.hairline"] }]} />
          <View style={styles.summaryCell}>
            <Text style={[styles.summaryValue, typography("title2"), { color: colors["status.done"] }]}>
              3
            </Text>
            <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
              Agents online
            </Text>
          </View>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {AGENT_FILTERS.map(({ key, label }) => {
            const selected = filter === key;
            const accent =
              key === "pi"
                ? colors["accent.pi"]
                : key === "codex"
                  ? colors["accent.codex"]
                  : key === "claude"
                    ? colors["accent.claude"]
                    : colors["text.primary"];
            return (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityLabel={`Filter by ${label}`}
                onPress={() => setFilter(key)}
                style={[
                  styles.filterPill,
                  {
                    backgroundColor: selected ? withAlpha(accent, 0.14) : colors["bg.surface"],
                    borderColor: selected ? withAlpha(accent, 0.45) : colors["border.hairline"],
                  },
                ]}
              >
                {key !== "all" ? (
                  <View style={[styles.filterDot, { backgroundColor: accent }]} />
                ) : null}
                <Text
                  style={[
                    typography("chip"),
                    { color: selected ? accent : colors["text.secondary"] },
                  ]}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {sections.needsYou.length > 0 ? (
          <>
            <SectionHeader label="NEEDS YOU" count={sections.needsYou.length} right="oldest first" />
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
          </>
        ) : null}

        {sections.running.length > 0 ? (
          <>
            <SectionHeader label="RUNNING" count={sections.running.length} right="live" />
            {sections.running.map((session) => (
              <SessionRow
                key={session.id}
                session={session}
                timeLabel="0:42"
                onPress={() => router.push(`/session/${session.id}`)}
              />
            ))}
          </>
        ) : null}

        {sections.recent.length > 0 ? (
          <>
            <SectionHeader label="RECENT" count={sections.recent.length} />
            {sections.recent.map((session) => (
              <SessionRow
                key={session.id}
                session={session}
                timeLabel="2h ago"
                onPress={() => router.push(`/session/${session.id}`)}
              />
            ))}
          </>
        ) : (
          <Text style={[styles.empty, typography("caption"), { color: colors["text.tertiary"] }]}>
            No sessions for this agent yet.
          </Text>
        )}
      </ScrollView>

      <View pointerEvents="box-none" style={styles.bottomDock}>
        <PressableScale
          onPress={() => router.push("/new-session")}
          accessibilityLabel="New session"
          style={[
            styles.newSessionBar,
            {
              backgroundColor: colors["bg.surface3"],
              borderColor: colors["border.strong"],
            },
          ]}
        >
          <Text style={[styles.plusGlyph, typography("title2"), { color: colors["primary.bg"] }]}>
            ＋
          </Text>
          <Text style={[typography("button"), { color: colors["text.primary"] }]}>New session</Text>
          <View
            style={[
              styles.dockHint,
              { backgroundColor: colors["bg.surface2"], borderColor: colors["border.hairline"] },
            ]}
          >
            <Text style={[typography("chip"), { color: colors["text.tertiary"] }]}>3 agents</Text>
          </View>
        </PressableScale>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    paddingTop: 58,
  },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  brand: {
    fontSize: 28,
    lineHeight: 32,
  },
  headerRight: {
    alignItems: "flex-end",
    gap: 6,
  },
  livePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  liveDot: {
    width: 5,
    height: 5,
    borderRadius: 999,
  },
  content: {
    paddingHorizontal: 16,
    paddingBottom: 120,
  },
  summaryStrip: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 12,
    marginTop: 4,
  },
  summaryCell: {
    flex: 1,
    alignItems: "center",
    gap: 2,
  },
  summaryValue: {
    fontSize: 18,
    lineHeight: 22,
  },
  summaryDivider: {
    width: StyleSheet.hairlineWidth,
    height: 26,
  },
  filterRow: {
    gap: 8,
    paddingVertical: 14,
    paddingRight: 8,
  },
  filterPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  filterDot: {
    width: 6,
    height: 6,
    borderRadius: 999,
  },
  empty: {
    marginTop: 24,
    textAlign: "center",
  },
  bottomDock: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 30,
  },
  newSessionBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    height: 54,
    paddingHorizontal: 16,
    borderRadius: tokens.radius.input + 2,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: "#000000",
    shadowOpacity: 0.45,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
  },
  plusGlyph: {
    fontSize: 18,
    lineHeight: 22,
  },
  dockHint: {
    marginLeft: "auto",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
