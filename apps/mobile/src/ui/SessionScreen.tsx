import type { ApprovalDecision, TimelineItem } from "@cockpit/protocol";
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
import { AmbientBackground } from "./AmbientBackground.tsx";
import { ApprovalSheet } from "./ApprovalSheet.tsx";
import { Composer } from "./Composer.tsx";
import { MessageBubble } from "./MessageBubble.tsx";
import { PressableScale } from "./PressableScale.tsx";
import { StatusChip } from "./StatusChip.tsx";
import { ThinkingDisclosure } from "./ThinkingDisclosure.tsx";
import { ToolCard } from "./ToolCard.tsx";
import { agentMeta, typography, withAlpha } from "./colors.ts";

function nodeGlyph(item: TimelineItem, agent: "pi" | "codex" | "claude"): string {
  if (item.kind === "user_message") return "↑";
  if (item.kind === "assistant_text") return agentMeta(agent).glyph;
  if (item.kind === "thinking") return "✦";
  if (item.kind === "tool_call" || item.kind === "diff") {
    const map: Record<string, string> = { edit: "✎", test: "✓", bash: "⌘", read: "▤" };
    return map[item.tool?.name ?? "other"] ?? "•";
  }
  if (item.kind === "notice" || item.kind === "turn_summary") return "✓";
  return "•";
}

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
  const accent = colors[agentMeta(session.agent).accentKey];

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
      const running = applyEvent(resolved, {
        seq: seq + 1,
        type: "session_status",
        sessionId: approval.sessionId,
        status: "running",
        lastLine: decision === "deny" ? "Denied — agent notified" : "Running migrations…",
      });
      const label =
        decision === "allow_once"
          ? `Allowed · ${approval.command ?? approval.title}`
          : decision === "allow_always"
            ? `Always allowed · ${approval.command ?? approval.title}`
            : decision === "deny_with_message"
              ? `Denied with message · ${message ?? ""}`.trim()
              : `Denied · ${approval.command ?? approval.title}`;
      return applyEvent(running, {
        seq: seq + 2,
        type: "item_start",
        item: {
          id: `i_resolved_${approval.id}`,
          sessionId: approval.sessionId,
          seq: seq + 2,
          kind: "notice",
          createdAt: Date.now(),
          status: "done",
          notice: { code: "approval_resolved", text: label, severity: "info" },
        },
      });
    });
    setSheetOpen(false);
  };

  const running = session.status === "running";

  return (
    <View style={[styles.screen, { backgroundColor: colors["bg.canvas"] }]}>
      <AmbientBackground />
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <PressableScale
            onPress={() => router.back()}
            accessibilityLabel="Back to inbox"
            style={[
              styles.backButton,
              { backgroundColor: colors["bg.surface"], borderColor: colors["border.hairline"] },
            ]}
          >
            <Text style={[typography("title2"), { color: colors["text.primary"] }]}>‹</Text>
          </PressableScale>
          <AgentBadge agent={session.agent} size={28} live={running} />
          <View style={styles.headerRepo}>
            <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
              {session.repo?.name ?? "repo"}
              {session.repo?.branch ? ` · ${session.repo.branch}` : ""}
            </Text>
            <Text style={[typography("caption"), { color: colors["text.tertiary"] }]}>
              0:42 elapsed
            </Text>
          </View>
          <StatusChip status={session.status} />
        </View>
        <Text style={[styles.title, typography("title2"), { color: colors["text.primary"] }]}>
          {session.title}
        </Text>
        <View style={styles.metaRow}>
          <View
            style={[
              styles.metaPill,
              { backgroundColor: colors["bg.surface2"], borderColor: colors["border.hairline"] },
            ]}
          >
            <Text style={[typography("chip"), { color: colors["text.secondary"] }]}>
              {session.modelDisplay ?? session.model ?? "default model"}
            </Text>
          </View>
          {session.thinking ? (
            <View
              style={[
                styles.metaPill,
                { backgroundColor: colors["bg.surface2"], borderColor: colors["border.hairline"] },
              ]}
            >
              <Text style={[typography("chip"), { color: colors["text.secondary"] }]}>
                thinking {session.thinking}
              </Text>
            </View>
          ) : null}
          <View
            style={[
              styles.metaPill,
              { backgroundColor: colors["bg.surface2"], borderColor: colors["border.hairline"] },
            ]}
          >
            <Text style={[typography("chip"), { color: colors["text.secondary"] }]}>
              {typeof session.contextPct === "number" ? `${session.contextPct}% ctx` : "ctx 12%"}
            </Text>
          </View>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.timeline} showsVerticalScrollIndicator={false}>
        {items.map((item, index) => {
          const last = index === items.length - 1;
          const glyph = nodeGlyph(item, session.agent);
          const isAccentNode =
            item.kind === "assistant_text" ||
            item.kind === "tool_call" ||
            item.kind === "diff" ||
            item.kind === "thinking";
          const nodeColor = isAccentNode ? accent : colors["text.tertiary"];
          return (
            <View key={item.id} style={styles.railItem}>
              <View style={styles.rail}>
                <View
                  style={[
                    styles.node,
                    {
                      backgroundColor: withAlpha(nodeColor, 0.12),
                      borderColor: withAlpha(nodeColor, 0.3),
                    },
                  ]}
                >
                  <Text style={{ color: nodeColor, fontSize: 12, fontWeight: "700" }}>{glyph}</Text>
                </View>
                {!last ? (
                  <View style={[styles.railLine, { backgroundColor: colors["border.hairline"] }]} />
                ) : null}
              </View>
              <View style={styles.railContent}>
                {item.kind === "user_message" ? (
                  <>
                    <Text style={[styles.itemLabel, typography("chip"), { color: colors["text.tertiary"] }]}>
                      YOU
                    </Text>
                    <MessageBubble role="user" text={item.text ?? ""} />
                  </>
                ) : null}
                {item.kind === "assistant_text" ? (
                  <>
                    <Text style={[styles.itemLabel, typography("chip"), { color: accent }]}>
                      {agentMeta(session.agent).label.toUpperCase()}
                    </Text>
                    <MessageBubble
                      role="assistant"
                      text={item.text ?? ""}
                      streaming={item.status === "streaming"}
                      streamingColor={accent}
                    />
                  </>
                ) : null}
                {item.kind === "thinking" ? (
                  <ThinkingDisclosure text={item.text} durationMs={item.durationMs} />
                ) : null}
                {item.kind === "tool_call" || item.kind === "diff" ? (
                  <ToolCard item={item} />
                ) : null}
                {item.kind === "turn_summary" || item.kind === "notice" ? (
                  <MessageBubble
                    role="system"
                    text={item.notice?.text ?? "Completed"}
                  />
                ) : null}
              </View>
            </View>
          );
        })}
      </ScrollView>

      {approval ? (
        <View
          style={[
            styles.stickyApproval,
            {
              backgroundColor: colors["bg.surface3"],
              borderColor: withAlpha(colors["status.needsYou"], 0.45),
            },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Needs approval: ${approval.title}`}
            onPress={() => setSheetOpen(true)}
          >
            <View style={styles.stickyHeader}>
              <View
                style={[
                  styles.stickyIcon,
                  {
                    backgroundColor: withAlpha(colors["status.needsYou"], 0.14),
                    borderColor: withAlpha(colors["status.needsYou"], 0.35),
                  },
                ]}
              >
                <Text style={{ color: colors["status.needsYou"], fontWeight: "700" }}>!</Text>
              </View>
              <View style={styles.stickyText}>
                <Text style={[typography("bodyStrong"), { color: colors["text.primary"] }]}>
                  {approval.title}
                </Text>
                {approval.command ? (
                  <Text
                    numberOfLines={1}
                    style={[typography("codeSmall"), { color: colors["text.secondary"] }]}
                  >
                    {approval.command}
                  </Text>
                ) : null}
              </View>
              <Text style={[typography("chip"), { color: colors["status.needsYou"] }]}>Review</Text>
            </View>
          </Pressable>
          <View style={styles.stickyActions}>
            <PressableScale
              onPress={() => resolve("allow_once")}
              accessibilityLabel="Allow once"
              outerStyle={styles.stickyAllowOuter}
              style={[styles.stickyAllow, { backgroundColor: colors["primary.bg"] }]}
            >
              <Text style={[typography("chip"), { color: colors["primary.fg"] }]}>Allow once</Text>
            </PressableScale>
            <PressableScale
              onPress={() => resolve("deny")}
              accessibilityLabel="Deny"
              style={[
                styles.stickyDeny,
                { backgroundColor: withAlpha(colors["danger.fg"], 0.1), borderColor: colors["danger.border"] },
              ]}
            >
              <Text style={[typography("chip"), { color: colors["danger.fg"] }]}>Deny</Text>
            </PressableScale>
          </View>
        </View>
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
    paddingTop: 58,
  },
  center: {
    alignItems: "center",
    justifyContent: "center",
  },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 10,
    gap: 6,
  },
  headerTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  backButton: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
  },
  headerRepo: {
    flex: 1,
    gap: 1,
  },
  title: {
    marginTop: 2,
  },
  metaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  metaPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  timeline: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 26,
  },
  railItem: {
    flexDirection: "row",
    gap: 10,
  },
  rail: {
    width: 26,
    alignItems: "center",
  },
  node: {
    width: 26,
    height: 26,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: 2,
  },
  railLine: {
    flex: 1,
    width: StyleSheet.hairlineWidth,
    marginVertical: 4,
  },
  railContent: {
    flex: 1,
    paddingBottom: 18,
    gap: 4,
  },
  itemLabel: {
    letterSpacing: 1,
  },
  stickyApproval: {
    marginHorizontal: 12,
    marginBottom: 8,
    borderRadius: 18,
    borderWidth: 1,
    padding: 12,
    gap: 10,
    shadowColor: "#000000",
    shadowOpacity: 0.4,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
  },
  stickyHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  stickyIcon: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
  },
  stickyText: {
    flex: 1,
    gap: 1,
  },
  stickyActions: {
    flexDirection: "row",
    gap: 8,
  },
  stickyAllowOuter: {
    flex: 1,
  },
  stickyAllow: {
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  stickyDeny: {
    height: 40,
    paddingHorizontal: 18,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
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
