import type { AgentKind, Approval, ApprovalDecision } from "@cockpit/protocol";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { buildMockEvents } from "../state/mock.ts";
import {
  applyEvent,
  applyEvents,
  inboxSections,
  initialState,
  pendingApprovalForSession,
} from "../state/reducer.ts";
import { palette } from "../theme/tokens.ts";
import { AmbientBackground } from "./AmbientBackground.tsx";
import { CockpitMark } from "./CockpitMark.tsx";
import { typography } from "./colors.ts";
import { NeedsYouCard } from "./NeedsYouCard.tsx";
import { PressableScale } from "./PressableScale.tsx";
import { SectionHeader } from "./SectionHeader.tsx";
import { SessionRow } from "./SessionRow.tsx";

const AGENT_FILTERS: Array<{ key: AgentKind | "all"; label: string }> = [
  { key: "all", label: "ALL" },
  { key: "pi", label: "PI" },
  { key: "codex", label: "CODEX" },
  { key: "claude", label: "CLAUDE" },
];

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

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
  const allSessions = Object.values(state.sessions);
  const countByAgent = (key: AgentKind | "all"): number =>
    key === "all" ? allSessions.length : allSessions.filter((s) => s.agent === key).length;
  const onlineAgents = state.agents
    ? Object.values(state.agents).filter((a) => a.available).length
    : 0;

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
            <Text
              style={[styles.brand, typography("largeTitle"), { color: colors["text.primary"] }]}
            >
              COCKPIT
            </Text>
            <Text style={[typography("chip"), { color: colors["text.secondary"] }]}>
              <Text style={{ color: colors["status.needsYou"] }}>■</Text> {onlineAgents} AGENTS /
              PRIVATE MESH
            </Text>
          </View>
        </View>
        <View style={styles.headerRight}>
          <View style={[styles.liveBox, { borderColor: colors["border.strong"] }]}>
            <View style={[styles.liveSquare, { backgroundColor: colors["status.needsYou"] }]} />
            <Text style={[typography("chip"), { color: colors["text.primary"] }]}>LIVE</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open Design Lab"
            onPress={() => router.push("/design")}
            style={[styles.labButton, { borderColor: colors["border.strong"] }]}
          >
            <Text style={[typography("chip"), { color: colors["text.primary"] }]}>LAB</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View
          style={[
            styles.telemetry,
            { borderColor: colors["border.hairline"], backgroundColor: colors["bg.surface"] },
          ]}
        >
          <View style={[styles.cell, { borderRightColor: colors["border.hairline"] }]}>
            <Text style={[styles.cellNum, { color: colors["status.needsYou"] }]}>
              {pad(allSections.needsYou.length)}
            </Text>
            <Text style={[typography("chip"), { color: colors["text.secondary"] }]}>NEEDS YOU</Text>
          </View>
          <View style={[styles.cell, { borderRightColor: colors["border.hairline"] }]}>
            <Text style={[styles.cellNum, { color: colors["text.primary"] }]}>
              {pad(allSections.running.length)}
            </Text>
            <Text style={[typography("chip"), { color: colors["text.secondary"] }]}>RUNNING</Text>
          </View>
          <View style={[styles.cell, { borderRightColor: colors["border.hairline"] }]}>
            <Text style={[styles.cellNum, { color: colors["text.primary"] }]}>
              {pad(allSessions.length)}
            </Text>
            <Text style={[typography("chip"), { color: colors["text.secondary"] }]}>SESSIONS</Text>
          </View>
          <View style={styles.cell}>
            <Text style={[styles.cellNum, { color: colors["status.needsYou"] }]}>
              {pad(onlineAgents)}
            </Text>
            <Text style={[typography("chip"), { color: colors["text.secondary"] }]}>AGENTS</Text>
          </View>
        </View>

        <View style={[styles.tabs, { borderColor: colors["border.hairline"] }]}>
          {AGENT_FILTERS.map(({ key, label }) => {
            const selected = filter === key;
            return (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityLabel={`Filter by ${label}`}
                onPress={() => setFilter(key)}
                style={[
                  styles.tab,
                  {
                    backgroundColor: selected ? colors["bg.surface2"] : "transparent",
                    borderBottomColor: selected ? colors["status.needsYou"] : "transparent",
                  },
                ]}
              >
                <Text
                  style={[
                    typography("chip"),
                    { color: selected ? colors["text.primary"] : colors["text.tertiary"] },
                  ]}
                >
                  {label} {pad(countByAgent(key))}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {sections.needsYou.length > 0 ? (
          <>
            <SectionHeader
              label="NEEDS YOU"
              count={sections.needsYou.length}
              right="OLDEST FIRST"
            />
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
            <SectionHeader label="RUNNING" count={sections.running.length} right="LIVE" />
            {sections.running.map((session, i) => (
              <SessionRow
                key={session.id}
                index={pad(i + 1)}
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
            {sections.recent.map((session, i) => (
              <SessionRow
                key={session.id}
                index={pad(i + 1)}
                session={session}
                timeLabel="2H AGO"
                onPress={() => router.push(`/session/${session.id}`)}
              />
            ))}
          </>
        ) : (
          <Text style={[styles.empty, typography("chip"), { color: colors["text.tertiary"] }]}>
            NO SESSIONS FOR THIS AGENT
          </Text>
        )}
      </ScrollView>

      <PressableScale
        onPress={() => router.push("/new-session")}
        accessibilityLabel="New session"
        style={[
          styles.newSession,
          { backgroundColor: colors["bg.surface"], borderColor: colors["border.strong"] },
        ]}
      >
        <Text style={[typography("chip"), styles.newPlus, { color: colors["status.needsYou"] }]}>
          +
        </Text>
        <Text style={[typography("chip"), styles.newLabel, { color: colors["text.primary"] }]}>
          NEW SESSION
        </Text>
        <Text style={[typography("chip"), { color: colors["text.tertiary"] }]}>3 AGENTS →</Text>
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    paddingTop: 54,
  },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  brand: {
    fontSize: 38,
    lineHeight: 40,
  },
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  liveBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  liveSquare: {
    width: 6,
    height: 6,
  },
  labButton: {
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  content: {
    paddingHorizontal: 16,
    paddingBottom: 20,
  },
  telemetry: {
    flexDirection: "row",
    borderWidth: 1,
    marginTop: 4,
  },
  cell: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 8,
    gap: 2,
    borderRightWidth: 1,
  },
  cellNum: {
    fontSize: 28,
    lineHeight: 30,
    fontWeight: "800",
    letterSpacing: -0.8,
  },
  tabs: {
    flexDirection: "row",
    borderBottomWidth: 1,
    marginTop: 12,
  },
  tab: {
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderBottomWidth: 2,
  },
  empty: {
    marginTop: 24,
    textAlign: "center",
  },
  newSession: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    height: 54,
    paddingHorizontal: 16,
    borderTopWidth: 1,
  },
  newPlus: {
    fontSize: 16,
  },
  newLabel: {
    flex: 1,
    letterSpacing: 1.4,
  },
});
