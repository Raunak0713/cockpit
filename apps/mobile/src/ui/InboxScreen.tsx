import type { AgentKind } from "@cockpit/protocol";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { live, useLive } from "../state/app-live.ts";
import { inboxSections, pendingApprovalForSession } from "../state/reducer.ts";
import { type InboxState, inboxState } from "../state/selectors.ts";
import { palette, tokens } from "../theme/tokens.ts";
import { timeAgo } from "../util/time.ts";
import { AgentLogo } from "./AgentLogo.tsx";
import { Button } from "./Button.tsx";
import { CockpitMark } from "./CockpitMark.tsx";
import { agentMeta, typography } from "./colors.ts";
import { connectionText, inboxTop } from "./copy.ts";
import { Icon } from "./Icon.tsx";
import { NeedsYouCard } from "./NeedsYouCard.tsx";
import { PressableScale } from "./PressableScale.tsx";
import { SectionHeader } from "./SectionHeader.tsx";
import { SessionRow } from "./SessionRow.tsx";
import { Skeleton } from "./Skeleton.tsx";
import { useScreenInsets } from "./use-screen-insets.ts";

type Filter = AgentKind | "all";
const FILTERS: Filter[] = ["all", "pi", "codex", "claude"];

/** Times are shown in minutes, so this is often enough. */
const TICK_MS = 15_000;
/** Long enough to see that the pull was noticed. */
const PULL_MS = 600;

export function InboxScreen() {
  const state = useLive(inboxState);
  const [now, setNow] = useState(Date.now);
  useFocusEffect(
    useCallback(() => {
      setNow(Date.now());
      const timer = setInterval(() => setNow(Date.now()), TICK_MS);
      return () => clearInterval(timer);
    }, []),
  );
  return <InboxView state={state} now={now} />;
}

export function InboxView({ state, now }: { state: InboxState; now: number }) {
  const router = useRouter();
  const insets = useScreenInsets();
  const colors = palette("dark");
  const [filter, setFilter] = useState<Filter>("all");
  const [pulled, setPulled] = useState(false);
  const { phase, status, hasLoaded, answers } = state;
  const all = inboxSections(state);
  const matches = (session: { agent: AgentKind }) => filter === "all" || session.agent === filter;
  const running = all.running.filter(matches);
  const recent = all.recent.filter(matches);
  const agentsReady = state.agents
    ? Object.values(state.agents).filter((a) => a.available).length
    : 0;
  const isPaired = phase === "paired";
  const headline = isPaired
    ? inboxTop(state, {
        ...{ needsYou: all.needsYou.length, running: all.running.length, agentsReady },
      })
    : phase === "unpaired"
      ? { title: "No Mac yet", detail: "Pair this phone with your Mac to see your sessions." }
      : { title: "", detail: "" };
  const statusColor =
    status === "offline"
      ? colors["danger.fg"]
      : status === "live" && hasLoaded
        ? colors["status.running"]
        : colors["text.secondary"];
  const refresh = () => {
    live.refresh();
    setPulled(true);
    setTimeout(() => setPulled(false), PULL_MS);
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors["bg.canvas"], paddingTop: insets.top }]}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 96 }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          isPaired ? (
            <RefreshControl
              refreshing={pulled}
              onRefresh={refresh}
              tintColor={colors["text.secondary"]}
            />
          ) : undefined
        }
      >
        <View style={styles.topBar}>
          <CockpitMark size={26} />
          <Text style={[typography("bodyStrong"), styles.grow, { color: colors["text.primary"] }]}>
            Cockpit
          </Text>
          {isPaired ? (
            <View
              accessible
              accessibilityLabel={`Connection: ${connectionText(status, hasLoaded)}`}
              style={styles.status}
            >
              <View style={[styles.dot, { backgroundColor: statusColor }]} />
              <Text style={[typography("caption"), { color: statusColor }]}>
                {connectionText(status, hasLoaded)}
              </Text>
            </View>
          ) : null}
          {process.env.NODE_ENV === "production" ? null : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open Design Lab"
              onPress={() => router.push("/design")}
              style={styles.lab}
            >
              <Text style={[typography("caption"), { color: colors["text.tertiary"] }]}>Lab</Text>
            </Pressable>
          )}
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

        {phase === "unpaired" ? (
          <Button
            kind="signal"
            label="Pair with your Mac"
            onPress={() => router.push("/pair")}
            outerStyle={styles.help}
          />
        ) : null}

        {isPaired && status === "offline" ? (
          <View style={styles.help}>
            <Text style={[typography("body"), { color: colors["text.primary"] }]}>
              Check that your Mac is awake, that Cockpit runs on it, and that Tailscale is on there
              and on this phone. We keep trying.
            </Text>
            <Button label="Try now" onPress={() => live.refresh()} />
            <Button label="Pair again" onPress={() => router.push("/pair")} />
          </View>
        ) : null}

        {isPaired && !hasLoaded && status !== "offline" ? (
          <View style={styles.help}>
            <Skeleton height={52} radius={tokens.radius.card} />
            <Skeleton height={52} radius={tokens.radius.card} />
          </View>
        ) : null}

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
                  timeLabel={timeAgo(now - approval.createdAt)}
                  answer={answers[approval.id]}
                  onOpen={() => router.push(`/approval/${approval.id}`)}
                  onAllow={() => void live.answer(approval.id, { decision: "allow_once" })}
                  onDeny={() => void live.answer(approval.id, { decision: "deny" })}
                />
              );
            })}
          </View>
        ) : null}

        {hasLoaded ? (
          <>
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
                    timeLabel={timeAgo(now - session.updatedAt)}
                    onPress={() => router.push(`/session/${session.id}`)}
                    onLongPress={() => router.push(`/delete/${session.id}`)}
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
                    timeLabel={timeAgo(now - session.updatedAt)}
                    onPress={() => router.push(`/session/${session.id}`)}
                    onLongPress={() => router.push(`/delete/${session.id}`)}
                  />
                ))}
              </>
            ) : null}

            {running.length + recent.length === 0 ? (
              <Text
                style={[typography("caption"), styles.empty, { color: colors["text.tertiary"] }]}
              >
                {filter === "all"
                  ? "No other sessions yet"
                  : `No running or recent ${agentMeta(filter).label} sessions`}
              </Text>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Notifications"
              onPress={() => router.push("/notifications")}
              style={[styles.link, styles.firstLink]}
            >
              <Text style={[typography("caption"), { color: colors["text.tertiary"] }]}>
                Notifications
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="See what is always allowed"
              onPress={() => router.push("/rules")}
              style={styles.link}
            >
              <Text style={[typography("caption"), { color: colors["text.tertiary"] }]}>
                Always allowed commands
              </Text>
            </Pressable>
          </>
        ) : null}
      </ScrollView>

      {isPaired ? (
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
      ) : null}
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
  status: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  link: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  firstLink: {
    marginTop: 16,
  },
  help: {
    marginTop: 24,
    gap: 12,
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
