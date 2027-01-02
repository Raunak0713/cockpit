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
import { palette, tokens } from "../theme/tokens.ts";
import { AgentLogo } from "./AgentLogo.tsx";
import { CockpitMark } from "./CockpitMark.tsx";
import { agentMeta, typography } from "./colors.ts";
import { inboxHeadline } from "./copy.ts";
import { Icon } from "./Icon.tsx";
import { NeedsYouCard } from "./NeedsYouCard.tsx";
import { PressableScale } from "./PressableScale.tsx";
import { SectionHeader } from "./SectionHeader.tsx";
import { SessionRow } from "./SessionRow.tsx";
import { useScreenInsets } from "./use-screen-insets.ts";

type Filter = AgentKind | "all";
const FILTERS: Filter[] = ["all", "pi", "codex", "claude"];

export function InboxScreen() {
  const router = useRouter();
  const insets = useScreenInsets();
  const colors = palette("dark");
  const initial = useMemo(() => applyEvents(initialState(), buildMockEvents().slice(0, 7)), []);
  const [state, setState] = useState(initial);
  const [filter, setFilter] = useState<Filter>("all");
  const all = inboxSections(state);
  const matches = (session: { agent: AgentKind }) => filter === "all" || session.agent === filter;
  const running = all.running.filter(matches);
  const recent = all.recent.filter(matches);
  const agentsReady = state.agents
    ? Object.values(state.agents).filter((a) => a.available).length
    : 0;
  const headline = inboxHeadline({
    needsYou: all.needsYou.length,
    running: all.running.length,
    agentsReady,
  });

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
        lastLine: decision === "deny" ? "Denied, looking for another way" : "Running migrations…",
      });
    });
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors["bg.canvas"], paddingTop: insets.top }]}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 96 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.topBar}>
          <CockpitMark size={26} />
          <Text style={[typography("bodyStrong"), styles.grow, { color: colors["text.primary"] }]}>
            Cockpit
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Pair with your Mac"
            onPress={() => router.push("/pair")}
            style={styles.lab}
          >
            <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>Pair</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open Design Lab"
            onPress={() => router.push("/design")}
            style={styles.lab}
          >
            <Text style={[typography("caption"), { color: colors["text.tertiary"] }]}>Lab</Text>
          </Pressable>
        </View>

        <Text
          accessibilityRole="header"
          style={[typography("largeTitle"), styles.headline, { color: colors["text.primary"] }]}
        >
          {headline.title}
        </Text>
        <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
          {headline.detail}
        </Text>

        {/* Requests ignore the filter: something waiting on you must never be hidden. */}
        {all.needsYou.length > 0 ? (
          <View style={styles.requests}>
            {all.needsYou.map((session) => {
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
          </View>
        ) : null}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.filters}
          contentContainerStyle={styles.filtersInner}
        >
          {FILTERS.map((key) => {
            const selected = filter === key;
            const label = key === "all" ? "All" : agentMeta(key).label;
            return (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityLabel={key === "all" ? "Show all agents" : `Show only ${label}`}
                accessibilityState={{ selected }}
                onPress={() => setFilter(key)}
                hitSlop={{ top: 4, bottom: 4 }}
                style={[
                  styles.filter,
                  { backgroundColor: selected ? colors["bg.surface3"] : colors["bg.surface"] },
                ]}
              >
                {key === "all" ? null : <AgentLogo agent={key} size={15} />}
                <Text
                  style={[
                    typography("caption"),
                    styles.filterText,
                    { color: selected ? colors["text.primary"] : colors["text.secondary"] },
                  ]}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {running.length > 0 ? (
          <>
            <SectionHeader label="Running" />
            {running.map((session) => (
              <SessionRow
                key={session.id}
                session={session}
                timeLabel="0:42"
                onPress={() => router.push(`/session/${session.id}`)}
              />
            ))}
          </>
        ) : null}

        {recent.length > 0 ? (
          <>
            <SectionHeader label="Recent" />
            {recent.map((session) => (
              <SessionRow
                key={session.id}
                session={session}
                timeLabel="2h"
                onPress={() => router.push(`/session/${session.id}`)}
              />
            ))}
          </>
        ) : null}

        {running.length + recent.length === 0 ? (
          <Text style={[typography("caption"), styles.empty, { color: colors["text.tertiary"] }]}>
            {filter === "all"
              ? "No other sessions yet"
              : `No running or recent ${agentMeta(filter).label} sessions`}
          </Text>
        ) : null}
      </ScrollView>

      <PressableScale
        onPress={() => router.push("/new-session")}
        accessibilityLabel="New session"
        outerStyle={[styles.newOuter, { bottom: insets.bottom + 8 }]}
        style={[
          styles.newButton,
          { backgroundColor: colors["text.primary"], borderColor: colors["bg.canvas"] },
        ]}
      >
        <Icon name="plus" color={colors["bg.canvas"]} size={17} />
        <Text style={[typography("button"), { color: colors["bg.canvas"] }]}>New session</Text>
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 20,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 44,
  },
  grow: {
    flex: 1,
  },
  lab: {
    minWidth: 44,
    minHeight: 44,
    alignItems: "flex-end",
    justifyContent: "center",
  },
  headline: {
    marginTop: 18,
    marginBottom: 4,
  },
  requests: {
    marginTop: 20,
    marginHorizontal: -8,
    gap: 10,
  },
  filters: {
    marginTop: 24,
    marginHorizontal: -20,
    flexGrow: 0,
  },
  filtersInner: {
    paddingHorizontal: 20,
    gap: 8,
  },
  filter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: tokens.radius.pill,
  },
  filterText: {
    fontWeight: "600",
  },
  empty: {
    marginTop: 40,
    textAlign: "center",
  },
  newOuter: {
    position: "absolute",
    right: 20,
  },
  newButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 54,
    paddingHorizontal: 22,
    borderRadius: tokens.radius.pill,
    borderWidth: 4,
  },
});
