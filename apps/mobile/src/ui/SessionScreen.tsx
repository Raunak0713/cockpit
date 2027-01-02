import type { ApprovalDecision } from "@cockpit/protocol";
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
import { palette, tokens } from "../theme/tokens.ts";
import { ActivityBars } from "./ActivityBars.tsx";
import { AgentBadge } from "./AgentBadge.tsx";
import { ApprovalSheet } from "./ApprovalSheet.tsx";
import { Button } from "./Button.tsx";
import { Composer, type SendWhen } from "./Composer.tsx";
import { typography, withAlpha } from "./colors.ts";
import { askText, isHighRisk, riskText, sessionContext, sortedRisks } from "./copy.ts";
import { Icon } from "./Icon.tsx";
import { MessageBubble } from "./MessageBubble.tsx";
import { PressableScale } from "./PressableScale.tsx";
import { StatusChip } from "./StatusChip.tsx";
import { ThinkingDisclosure } from "./ThinkingDisclosure.tsx";
import { ToolCard } from "./ToolCard.tsx";
import { useScreenInsets } from "./use-screen-insets.ts";

export function SessionScreen({ id }: { id: string }) {
  const router = useRouter();
  const colors = palette("dark");
  const insets = useScreenInsets();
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
        <Text style={[typography("body"), { color: colors["text.secondary"] }]}>
          This session is gone
        </Text>
      </View>
    );
  }
  const items = sessionItems(state, session.id);
  const approval = pendingApprovalForSession(state, session.id);
  const lime = colors["status.needsYou"];
  const ink = colors["text.onPrimary"];
  const highRisk = approval ? isHighRisk(approval) : false;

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
        lastLine: decision === "deny" ? "Denied, looking for another way" : "Running migrations…",
      });
      const label =
        decision === "allow_once"
          ? `You allowed ${approval.command ?? approval.title}`
          : decision === "allow_always"
            ? `You always allow ${approval.command ?? approval.title}`
            : decision === "deny_with_message"
              ? `You denied it: ${message ?? ""}`
              : `You denied ${approval.command ?? approval.title}`;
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

  const send = (text: string, _when: SendWhen) => {
    setState((prev) => {
      const seq = prev.lastSeq + 1;
      return applyEvent(prev, {
        seq,
        type: "item_start",
        item: {
          id: `i_sent_${seq}`,
          sessionId: session.id,
          seq,
          kind: "user_message",
          createdAt: Date.now(),
          status: "done",
          text,
        },
      });
    });
    snapAfterLayout();
  };

  const stop = () => {
    setState((prev) =>
      applyEvent(prev, {
        seq: prev.lastSeq + 1,
        type: "session_status",
        sessionId: session.id,
        status: "idle",
        lastLine: "Stopped by you",
      }),
    );
  };

  const running = session.status === "running";

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: colors["bg.canvas"], paddingTop: insets.top }]}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <View style={styles.header}>
        <PressableScale
          onPress={() => router.back()}
          accessibilityLabel="Back to inbox"
          style={styles.backButton}
        >
          <Icon name="back" color={colors["text.primary"]} size={19} />
        </PressableScale>
        <AgentBadge agent={session.agent} size={32} />
        <View style={styles.titleCol}>
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            style={[typography("bodyStrong"), { color: colors["text.primary"] }]}
          >
            {session.title}
          </Text>
          <Text
            numberOfLines={1}
            style={[typography("caption"), styles.context, { color: colors["text.secondary"] }]}
          >
            {sessionContext(session)}
          </Text>
        </View>
        {/* Waiting and running already have their own line above the message box. */}
        {session.status === "needs_you" || (running && session.lastLine) ? null : (
          <StatusChip status={session.status} />
        )}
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
        {[...items].reverse().map((item) => (
          <View key={item.id} style={[styles.entry, styles.flip]}>
            {item.kind === "user_message" ? (
              <MessageBubble role="user" text={item.text ?? ""} />
            ) : null}
            {item.kind === "assistant_text" ? (
              <MessageBubble
                role="assistant"
                text={item.text ?? ""}
                streaming={item.status === "streaming"}
              />
            ) : null}
            {item.kind === "thinking" ? (
              <ThinkingDisclosure text={item.text} durationMs={item.durationMs} />
            ) : null}
            {item.kind === "tool_call" || item.kind === "diff" ? <ToolCard item={item} /> : null}
            {item.kind === "turn_summary" || item.kind === "notice" ? (
              <MessageBubble role="system" text={item.notice?.text ?? "Completed"} />
            ) : null}
          </View>
        ))}
      </ScrollView>

      {running && session.lastLine && !keyboardOpen ? (
        <View style={styles.liveLine}>
          <ActivityBars color={colors["status.running"]} size={12} />
          <Text
            numberOfLines={1}
            style={[typography("caption"), styles.grow, { color: colors["text.secondary"] }]}
          >
            {session.lastLine}
          </Text>
        </View>
      ) : null}

      {approval ? (
        keyboardOpen ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Needs approval: ${approval.title}`}
            onPress={() => setSheetOpen(true)}
            style={[styles.alert, styles.alertCompact, { backgroundColor: lime }]}
          >
            <Text numberOfLines={1} style={[typography("bodyStrong"), styles.grow, { color: ink }]}>
              {approval.title}
            </Text>
            <Text style={[typography("caption"), { color: withAlpha(ink, 0.78) }]}>Review</Text>
          </Pressable>
        ) : (
          <View style={[styles.alert, { backgroundColor: lime }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Review: ${approval.title}`}
              onPress={() => setSheetOpen(true)}
              style={styles.alertText}
            >
              <View style={styles.grow}>
                <Text style={[typography("caption"), { color: withAlpha(ink, 0.78) }]}>
                  {highRisk ? riskText(sortedRisks(approval)[0] ?? "opaque") : askText(approval)}
                </Text>
                <Text style={[typography("title2"), { color: ink }]}>{approval.title}</Text>
                {approval.command ? (
                  <Text numberOfLines={1} style={[typography("code"), { color: ink }]}>
                    {approval.command}
                  </Text>
                ) : null}
              </View>
              <Icon name="forward" color={withAlpha(ink, 0.7)} size={15} />
            </Pressable>
            <View style={styles.alertActions}>
              <Button
                kind="inkOutline"
                label="Deny"
                onPress={() => resolve("deny")}
                outerStyle={styles.alertDeny}
              />
              <Button
                kind="ink"
                label={highRisk ? "Review first" : "Allow once"}
                onPress={() => (highRisk ? setSheetOpen(true) : resolve("allow_once"))}
                outerStyle={styles.grow}
              />
            </View>
          </View>
        )
      ) : null}

      <Composer
        agent={session.agent}
        running={running}
        compact={keyboardOpen}
        onSend={send}
        onStop={stop}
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
  },
  center: {
    alignItems: "center",
    justifyContent: "center",
  },
  grow: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingLeft: 6,
    paddingRight: 16,
    paddingBottom: 8,
  },
  backButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  titleCol: {
    flex: 1,
  },
  context: {
    fontSize: 12.5,
    lineHeight: 16,
  },
  timelineScroll: {
    flex: 1,
  },
  flip: {
    transform: [{ scaleY: -1 }],
  },
  timeline: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    flexGrow: 1,
    justifyContent: "flex-end",
  },
  entry: {
    paddingVertical: 8,
  },
  liveLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 8,
  },
  alert: {
    marginHorizontal: 12,
    marginTop: 4,
    padding: 14,
    gap: 12,
    borderRadius: tokens.radius.sheet,
  },
  alertCompact: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
  },
  alertText: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 2,
  },
  alertActions: {
    flexDirection: "row",
    gap: 8,
  },
  alertDeny: {
    width: 104,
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
