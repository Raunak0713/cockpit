import type { ApprovalDecision, TimelineItem } from "@cockpit/protocol";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ScrollViewInstance } from "react-native";
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { buildMockLiveSessionEvents } from "../state/mock.ts";
import {
  applyEvent,
  applyEvents,
  initialState,
  pendingApprovalForSession,
  sessionItems,
} from "../state/reducer.ts";
import { palette } from "../theme/tokens.ts";
import { AgentBadge } from "./AgentBadge.tsx";
import { AmbientBackground } from "./AmbientBackground.tsx";
import { ApprovalSheet } from "./ApprovalSheet.tsx";
import { Composer } from "./Composer.tsx";
import { agentMeta, typography, withAlpha } from "./colors.ts";
import { MessageBubble } from "./MessageBubble.tsx";
import { PressableScale } from "./PressableScale.tsx";
import { StatusChip } from "./StatusChip.tsx";
import { ThinkingDisclosure } from "./ThinkingDisclosure.tsx";
import { ToolCard } from "./ToolCard.tsx";

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function hasLabel(item: TimelineItem): boolean {
  return item.kind === "user_message" || item.kind === "assistant_text";
}

export function SessionScreen({ id }: { id: string }) {
  const router = useRouter();
  const colors = palette("dark");
  const initial = useMemo(() => applyEvents(initialState(), buildMockLiveSessionEvents()), []);
  const [state, setState] = useState(initial);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const lastHeight = useRef(0);
  const snapTimers = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const snapToBottom = useCallback(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, []);
  const snapAfterLayout = useCallback(() => {
    requestAnimationFrame(snapToBottom);
    for (const timer of snapTimers.current) clearTimeout(timer);
    snapTimers.current = [90, 240].map((ms) => setTimeout(snapToBottom, ms));
  }, [snapToBottom]);
  useEffect(() => {
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const showSub = Keyboard.addListener(showEvent, () => {
      setKeyboardOpen(true);
      snapAfterLayout();
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardOpen(false);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
      for (const timer of snapTimers.current) clearTimeout(timer);
    };
  }, [snapAfterLayout]);
  const session = state.sessions[id] ?? state.sessions.s_pi_migrate;
  if (!session) {
    return (
      <View style={[styles.screen, styles.center, { backgroundColor: colors["bg.canvas"] }]}>
        <Text style={[typography("chip"), { color: colors["text.tertiary"] }]}>
          SESSION NOT FOUND
        </Text>
      </View>
    );
  }
  const items = sessionItems(state, session.id);
  const approval = pendingApprovalForSession(state, session.id);
  const accent = colors[agentMeta(session.agent).accentKey];
  const lime = colors["status.needsYou"];
  const ink = colors["primary.fg"];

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
          ? `ALLOWED / ${approval.command ?? approval.title}`
          : decision === "allow_always"
            ? `ALWAYS ALLOWED / ${approval.command ?? approval.title}`
            : decision === "deny_with_message"
              ? `DENIED WITH MESSAGE / ${message ?? ""}`
              : `DENIED / ${approval.command ?? approval.title}`;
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
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: colors["bg.canvas"] }]}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <AmbientBackground />
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <PressableScale
            onPress={() => router.back()}
            accessibilityLabel="Back to inbox"
            style={[
              styles.backButton,
              { borderColor: colors["border.strong"], backgroundColor: colors["bg.surface"] },
            ]}
          >
            <Text style={[typography("bodyStrong"), { color: colors["text.primary"] }]}>←</Text>
          </PressableScale>
          <Text style={[typography("chip"), { color: colors["text.tertiary"] }]}>
            SESSION / S-{session.id.endsWith("migrate") ? "01" : session.id.slice(-2).toUpperCase()}
          </Text>
          <View style={styles.spacer} />
          <StatusChip status={session.status} />
        </View>

        <View style={styles.titleRow}>
          <AgentBadge agent={session.agent} size={40} live={running} />
          <View style={styles.titleCol}>
            <Text style={[typography("chip"), { color: accent }]}>
              {session.repo?.name?.toUpperCase() ?? "REPO"}
              {session.repo?.branch ? ` / ${session.repo.branch.toUpperCase()}` : ""}
            </Text>
            <Text style={[styles.title, { color: colors["text.primary"] }]}>{session.title}</Text>
          </View>
        </View>

        {!keyboardOpen ? (
          <Text style={[typography("chip"), { color: colors["text.tertiary"] }]}>
            {(session.modelDisplay ?? session.model ?? "DEFAULT MODEL").toUpperCase()} / THINKING{" "}
            {(session.thinking ?? "HIGH").toUpperCase()} / CTX{" "}
            {typeof session.contextPct === "number" ? session.contextPct : 12}%
          </Text>
        ) : null}
      </View>

      <ScrollView
        ref={scrollRef}
        style={[styles.timelineScroll, styles.flip]}
        contentContainerStyle={styles.timeline}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        decelerationRate="fast"
        scrollEventThrottle={16}
        onLayout={(event) => {
          const height = event.nativeEvent.layout.height;
          const shrank = lastHeight.current > 0 && height < lastHeight.current - 20;
          lastHeight.current = height;
          if (shrank || keyboardOpen || inputFocused) snapAfterLayout();
        }}
        onContentSizeChange={() => {
          if (keyboardOpen || inputFocused) snapToBottom();
        }}
      >
        {items
          .map((item, index) => ({ item, number: index + 1 }))
          .reverse()
          .map(({ item, number }, revIndex, ordered) => {
            const isVisualTop = revIndex === ordered.length - 1;
            return (
              <View key={item.id} style={[styles.logRow, styles.flip]}>
                <View style={styles.gutter}>
                  <Text style={[typography("chip"), { color: colors["text.tertiary"] }]}>
                    {pad(number)}
                  </Text>
                  {!isVisualTop ? (
                    <View style={[styles.rail, { backgroundColor: colors["border.hairline"] }]} />
                  ) : null}
                </View>
                <View style={styles.logContent}>
                  {hasLabel(item) ? (
                    item.kind === "assistant_text" ? (
                      <View style={styles.agentMark}>
                        <AgentBadge agent={session.agent} size={20} />
                      </View>
                    ) : (
                      <Text
                        style={[
                          styles.itemLabel,
                          typography("chip"),
                          { color: colors["text.tertiary"] },
                        ]}
                      >
                        [ YOU ]
                      </Text>
                    )
                  ) : null}
                  {item.kind === "user_message" ? (
                    <MessageBubble role="user" text={item.text ?? ""} />
                  ) : null}
                  {item.kind === "assistant_text" ? (
                    <MessageBubble
                      role="assistant"
                      text={item.text ?? ""}
                      streaming={item.status === "streaming"}
                      streamingColor={lime}
                    />
                  ) : null}
                  {item.kind === "thinking" ? (
                    <ThinkingDisclosure text={item.text} durationMs={item.durationMs} />
                  ) : null}
                  {item.kind === "tool_call" || item.kind === "diff" ? (
                    <ToolCard item={item} />
                  ) : null}
                  {item.kind === "turn_summary" || item.kind === "notice" ? (
                    <MessageBubble role="system" text={item.notice?.text ?? "COMPLETED"} />
                  ) : null}
                </View>
              </View>
            );
          })}
      </ScrollView>

      {approval ? (
        keyboardOpen ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Needs approval: ${approval.title}`}
            onPress={() => setSheetOpen(true)}
            style={[styles.alertCompact, { backgroundColor: lime, borderColor: ink }]}
          >
            <Text style={[typography("chip"), { color: ink }]}>! APPROVAL REQUIRED</Text>
            <Text style={[typography("chip"), { color: withAlpha(ink, 0.6) }]}>REVIEW ↑</Text>
          </Pressable>
        ) : (
          <View style={[styles.alertStrip, { backgroundColor: lime, borderColor: ink }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Needs approval: ${approval.title}`}
              onPress={() => setSheetOpen(true)}
            >
              <View style={styles.alertTop}>
                <Text style={[typography("chip"), { color: ink }]}>! APPROVAL REQUIRED</Text>
                <Text style={[typography("chip"), { color: withAlpha(ink, 0.6) }]}>
                  TAP TO REVIEW
                </Text>
              </View>
              <Text style={[styles.alertTitle, { color: ink }]}>{approval.title}</Text>
              {approval.command ? (
                <Text numberOfLines={1} style={[typography("code"), { color: ink }]}>
                  $ {approval.command}
                </Text>
              ) : null}
            </Pressable>
            <View style={styles.alertActions}>
              <PressableScale
                onPress={() => resolve("allow_once")}
                accessibilityLabel="Allow once"
                outerStyle={styles.alertAllowOuter}
                style={[styles.alertAllow, { backgroundColor: ink }]}
              >
                <Text style={[typography("chip"), styles.alertBtnText, { color: lime }]}>
                  ALLOW ONCE
                </Text>
              </PressableScale>
              <PressableScale
                onPress={() => resolve("deny")}
                accessibilityLabel="Deny"
                outerStyle={styles.alertDenyOuter}
                style={[styles.alertDeny, { borderColor: ink }]}
              >
                <Text style={[typography("chip"), styles.alertBtnText, { color: ink }]}>DENY</Text>
              </PressableScale>
            </View>
          </View>
        )
      ) : null}

      <Composer
        agent={session.agent}
        running={running}
        compact={keyboardOpen}
        onFocus={() => {
          setKeyboardOpen(true);
          setInputFocused(true);
          snapAfterLayout();
        }}
        onBlur={() => setInputFocused(false)}
      />

      {sheetOpen && approval ? (
        <View style={styles.sheetOverlay}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss approval sheet"
            style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]}
            onPress={() => setSheetOpen(false)}
          />
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            style={styles.sheetHolder}
          >
            <ApprovalSheet approval={approval} onResolve={resolve} />
          </KeyboardAvoidingView>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    paddingTop: 54,
  },
  center: {
    alignItems: "center",
    justifyContent: "center",
  },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 10,
    gap: 10,
  },
  headerTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  backButton: {
    width: 32,
    height: 32,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  spacer: {
    flex: 1,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  titleCol: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 28,
    lineHeight: 31,
    fontWeight: "800",
    letterSpacing: -0.7,
  },
  timelineScroll: {
    flex: 1,
  },
  flip: {
    transform: [{ scaleY: -1 }],
  },
  timeline: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 20,
    flexGrow: 1,
    justifyContent: "flex-end",
  },
  logRow: {
    flexDirection: "row",
    gap: 10,
  },
  gutter: {
    width: 22,
    alignItems: "center",
  },
  rail: {
    flex: 1,
    width: 1,
    marginVertical: 4,
  },
  logContent: {
    flex: 1,
    paddingBottom: 18,
    gap: 5,
  },
  itemLabel: {
    letterSpacing: 1.2,
  },
  agentMark: {
    alignSelf: "flex-start",
  },
  alertStrip: {
    borderTopWidth: 1,
    borderBottomWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 8,
  },
  alertCompact: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderBottomWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  alertTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  alertTitle: {
    fontSize: 20,
    lineHeight: 24,
    fontWeight: "800",
    letterSpacing: -0.4,
    marginTop: 2,
    marginBottom: 2,
  },
  alertActions: {
    flexDirection: "row",
    gap: 8,
  },
  alertAllowOuter: {
    flex: 1,
  },
  alertDenyOuter: {
    width: 92,
  },
  alertAllow: {
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  alertDeny: {
    height: 40,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  alertBtnText: {
    letterSpacing: 1.2,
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
