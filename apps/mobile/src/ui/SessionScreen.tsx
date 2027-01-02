import type { Approval, ResolveApprovalInput, Session, TimelineItem } from "@cockpit/protocol";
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
import type { ConnectionStatus } from "../net/socket.ts";
import { live, useLive } from "../state/app-live.ts";
import type { Answer, Reading, Switch } from "../state/live.ts";
import { asPicked } from "../state/new-chat.ts";
import type { OutMessage } from "../state/outbox.ts";
import { pendingApprovalForSession } from "../state/reducer.ts";
import { isStep, joinEdits } from "../state/timeline.ts";
import { palette, tokens } from "../theme/tokens.ts";
import { ActivityBars } from "./ActivityBars.tsx";
import { AgentBadge } from "./AgentBadge.tsx";
import { Button } from "./Button.tsx";
import { Composer } from "./Composer.tsx";
import { typography, withAlpha } from "./colors.ts";
import {
  askText,
  chatContext,
  connectionText,
  effortOf,
  isHighRisk,
  isShown,
  needsValue,
  openLabel,
  riskText,
  sortedRisks,
} from "./copy.ts";
import { Icon } from "./Icon.tsx";
import { OutboxEntry } from "./OutboxEntry.tsx";
import { PressableScale } from "./PressableScale.tsx";
import { Skeleton } from "./Skeleton.tsx";
import { StatusChip } from "./StatusChip.tsx";
import { TimelineEntry } from "./TimelineEntry.tsx";
import { useScreenInsets } from "./use-screen-insets.ts";

/** Further from the newest message than this, the person is reading something older. */
const AWAY_PX = 80;
/** How close to the oldest message the part before it starts loading. */
const OLDER_PX = 600;

const colors = palette("dark");
const NO_ITEMS: TimelineItem[] = [];

export function SessionScreen({ id }: { id: string }) {
  const router = useRouter();
  useEffect(() => {
    live.read(id);
    return () => live.read(null);
  }, [id]);
  const state = useLive((live) => {
    const { app, answers, stops, modes, outbox, reading, status, hasLoaded } = live;
    const approval = pendingApprovalForSession(app, id);
    return {
      ...{ change: live.switches[id], models: live.choices?.models },
      ...{ session: app.sessions[id], items: app.itemsBySession[id], approval, outbox },
      ...{ answer: approval ? answers[approval.id] : undefined, stop: stops[id] },
      mode: modes[id],
      ...{ reading, status, hasLoaded },
    };
  });
  const { approval, session, change, models } = state;
  return (
    <SessionView
      {...state}
      session={session && asPicked(session, change?.wanted, models)}
      outbox={state.outbox.filter(({ sessionId }) => sessionId === id)}
      draft={live.drafts.get(id)}
      onBack={() => (router.canGoBack() ? router.back() : router.replace("/"))}
      onReview={() => approval && router.push(`/approval/${approval.id}`)}
      onAnswer={(decision) => approval && void live.answer(approval.id, { decision })}
      onSend={(text, disposition) => live.send(id, text, disposition)}
      onDraft={(text) => void live.drafts.set(id, text)}
      onStop={() => void live.stop(id)}
      onAutoEdits={(isOn) => void live.setAutoEdits(id, isOn)}
      onModel={() => router.push(`/model/${id}`)}
      onDelete={() => router.push(`/delete/${id}`)}
      onOlder={() => void live.readOlder()}
      onTryAgain={() => live.tryAgain()}
      onSendAgain={(message) => live.sendAgain(message)}
      onDiscard={(message) => live.discard(message)}
    />
  );
}

export interface ConversationProps {
  session: Session;
  items?: TimelineItem[];
  outbox: OutMessage[];
  reading: Reading | null;
  approval: Approval | null;
  answer?: Answer;
  stop?: Answer;
  /** While auto edits are being turned on or off. */
  mode?: Answer;
  /** A change of the model, and why that did not work. */
  change?: Switch;
  status: ConnectionStatus;
  draft?: string;
  onBack: () => void;
  onReview: () => void;
  onAnswer: (decision: ResolveApprovalInput["decision"]) => void;
  onSend: (text: string, disposition: OutMessage["disposition"]) => void;
  onDraft: (text: string) => void;
  onStop: () => void;
  onAutoEdits: (isOn: boolean) => void;
  onModel: () => void;
  onDelete: () => void;
  onOlder: () => void;
  onTryAgain: () => void;
  onSendAgain: (clientMsgId: string) => void;
  onDiscard: (clientMsgId: string) => void;
}

export type SessionViewProps = Omit<ConversationProps, "session"> & {
  session?: Session;
  hasLoaded: boolean;
};

export function SessionView({ session, hasLoaded, ...rest }: SessionViewProps) {
  if (session) return <Conversation session={session} {...rest} />;
  return (
    <View style={[styles.screen, styles.center, { backgroundColor: colors["bg.canvas"] }]}>
      <Text style={[typography("body"), { color: colors["text.secondary"] }]}>
        {hasLoaded ? "This session is gone" : "Loading"}
      </Text>
      <Button label="Back to inbox" onPress={rest.onBack} />
    </View>
  );
}

function Conversation({
  session,
  items: all = NO_ITEMS,
  outbox,
  reading,
  approval,
  answer,
  stop,
  mode,
  change,
  status,
  draft,
  ...on
}: ConversationProps) {
  const items = useMemo(() => joinEdits(all.filter(isShown)), [all]);
  const insets = useScreenInsets();
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);
  /** What was the newest when the person scrolled up. Null while they see the newest. */
  const [awayFrom, setAwayFrom] = useState<string | null>(null);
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

  const context = chatContext(session);
  const isAuto = session.approvalMode === "auto_edits";
  const isAway = awayFrom !== null;
  const newest = items.at(-1)?.id ?? "";
  const running = session.status === "running" || session.status === "needs_you";
  const readingState = reading?.state ?? "loading";

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: colors["bg.canvas"], paddingTop: insets.top }]}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <View style={styles.header}>
        <PressableScale
          onPress={on.onBack}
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
            {session.title || "Untitled session"}
          </Text>
          {context ? (
            <Text
              numberOfLines={1}
              style={[typography("caption"), styles.context, { color: colors["text.secondary"] }]}
            >
              {context}
            </Text>
          ) : null}
        </View>
        {/* Waiting and running have their own line above the message box, and idle is no news. */}
        {session.status === "idle" ||
        session.status === "needs_you" ||
        (running && session.lastLine) ? null : (
          <StatusChip status={session.status} />
        )}
        {session.agent === "pi" ? (
          <PressableScale
            accessibilityRole="switch"
            accessibilityLabel="Edit files without asking"
            selected={isAuto}
            disabled={mode?.isSending}
            onPress={() => on.onAutoEdits(!isAuto)}
            style={styles.mode}
          >
            <View
              style={[
                styles.pill,
                {
                  backgroundColor: isAuto
                    ? withAlpha(colors["status.running"], 0.18)
                    : colors["bg.surface2"],
                },
              ]}
            >
              <Text
                style={[
                  typography("caption"),
                  { color: isAuto ? colors["status.running"] : colors["text.primary"] },
                ]}
              >
                {isAuto ? "Auto edits" : "Asks first"}
              </Text>
            </View>
          </PressableScale>
        ) : null}
        <PressableScale
          accessibilityLabel="Delete this chat"
          onPress={() => {
            Keyboard.dismiss();
            on.onDelete();
          }}
          style={styles.trash}
        >
          <Icon name="trash" color={colors["text.secondary"]} size={18} />
        </PressableScale>
      </View>
      {(mode?.problem ?? change?.problem) ? (
        <Text
          accessibilityRole="alert"
          style={[typography("caption"), styles.link, { color: colors["danger.fg"] }]}
        >
          {mode?.problem ?? change?.problem}
        </Text>
      ) : null}
      {status === "live" ? null : (
        <Text
          accessibilityRole="alert"
          style={[
            typography("caption"),
            styles.link,
            { color: status === "offline" ? colors["danger.fg"] : colors["text.secondary"] },
          ]}
        >
          {connectionText(status, true)}. This is what your Mac said last.
        </Text>
      )}

      <View style={styles.timelineScroll}>
        <ScrollView
          ref={scrollRef}
          style={[styles.timelineScroll, styles.flip]}
          contentContainerStyle={styles.timeline}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          decelerationRate="fast"
          scrollEventThrottle={16}
          // Keeps your place while you read something older.
          maintainVisibleContentPosition={isAway ? { minIndexForVisible: 0 } : undefined}
          onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
            const away = contentOffset.y > AWAY_PX;
            if (away !== isAway) setAwayFrom(away ? newest : null);
            const left = contentSize.height - contentOffset.y - layoutMeasurement.height;
            if (left < OLDER_PX && reading?.hasOlder) on.onOlder();
          }}
          onLayout={(event) => {
            const height = event.nativeEvent.layout.height;
            const shrank = lastHeight.current > 0 && height < lastHeight.current - 20;
            lastHeight.current = height;
            if (shrank || keyboardOpen || inputFocused) snapAfterLayout();
          }}
          onContentSizeChange={() => {
            if (!isAway && (keyboardOpen || inputFocused)) snapToBottom();
          }}
        >
          {[...outbox].reverse().map((message) => (
            <View key={message.clientMsgId} style={[styles.entry, styles.flip]}>
              <OutboxEntry
                agent={session.agent}
                message={message}
                onSendAgain={on.onSendAgain}
                onDiscard={on.onDiscard}
              />
            </View>
          ))}
          {[...items].reverse().map((item) => (
            <View key={item.id} style={[isStep(item) ? null : styles.entry, styles.flip]}>
              <TimelineEntry agent={session.agent} item={item} />
            </View>
          ))}
          <View key="top" style={[styles.top, styles.flip]}>
            {readingState === "failed" ? (
              <>
                <Text style={[typography("body"), { color: colors["text.secondary"] }]}>
                  The conversation could not be loaded.
                </Text>
                <Button label="Try again" onPress={on.onTryAgain} />
              </>
            ) : readingState === "loading" ? (
              <>
                <Skeleton width="60%" />
                <Skeleton width="85%" />
              </>
            ) : reading?.hasOlder ? (
              <Button
                label={reading.isLoadingOlder ? "Loading…" : "Show older messages"}
                disabled={reading.isLoadingOlder}
                onPress={on.onOlder}
              />
            ) : null}
          </View>
        </ScrollView>
        {isAway && awayFrom !== newest ? (
          <PressableScale
            accessibilityLabel="New activity, go to the newest message"
            onPress={() => {
              setAwayFrom(null);
              scrollRef.current?.scrollTo({ y: 0, animated: true });
            }}
            outerStyle={styles.newsOuter}
            style={[styles.news, { backgroundColor: colors["bg.surface3"] }]}
          >
            <Icon name="down" color={colors["text.primary"]} size={13} />
            <Text style={[typography("caption"), { color: colors["text.primary"] }]}>
              New activity
            </Text>
          </PressableScale>
        ) : null}
      </View>

      {session.status === "running" && session.lastLine && !keyboardOpen ? (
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
        <RequestAlert
          approval={approval}
          answer={answer}
          compact={keyboardOpen}
          onAnswer={on.onAnswer}
          onReview={() => {
            Keyboard.dismiss();
            on.onReview();
          }}
        />
      ) : null}

      {stop?.problem ? (
        <Text
          accessibilityRole="alert"
          style={[typography("caption"), styles.link, { color: colors["danger.fg"] }]}
        >
          The run was not stopped. {stop.problem}
        </Text>
      ) : null}

      <Composer
        agent={session.agent}
        running={running}
        stopping={stop?.isSending}
        compact={keyboardOpen}
        draft={draft}
        {...(session.agent === "pi"
          ? { model: session.modelDisplay ?? session.model ?? "Pick a model" }
          : {})}
        effort={effortOf(session)}
        onModel={() => {
          Keyboard.dismiss();
          on.onModel();
        }}
        onDraft={on.onDraft}
        onSend={(text, when) => {
          on.onSend(text, running ? when : "auto");
          setAwayFrom(null);
          snapAfterLayout();
        }}
        onStop={on.onStop}
        onFocus={() => {
          setKeyboardOpen(true);
          setInputFocused(true);
          snapAfterLayout();
        }}
        onBlur={() => setInputFocused(false)}
      />
    </KeyboardAvoidingView>
  );
}

interface RequestAlertProps {
  approval: Approval;
  answer?: Answer;
  compact: boolean;
  onAnswer: (decision: ResolveApprovalInput["decision"]) => void;
  onReview: () => void;
}

/** What the agent is waiting for. Small while the keyboard is open. */
function RequestAlert({ approval, answer, compact, onAnswer, onReview }: RequestAlertProps) {
  const lime = colors["status.needsYou"];
  const ink = colors["text.onPrimary"];
  const soft = { color: withAlpha(ink, 0.78) };
  const highRisk = isHighRisk(approval);
  const mustReview = highRisk || needsValue(approval);
  const isSending = answer?.isSending === true;
  if (compact) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Needs approval: ${approval.title}`}
        onPress={onReview}
        style={[styles.alert, styles.alertCompact, { backgroundColor: lime }]}
      >
        <Text numberOfLines={1} style={[typography("bodyStrong"), styles.grow, { color: ink }]}>
          {approval.title}
        </Text>
        <Text style={[typography("caption"), soft]}>{isSending ? "Sending…" : "Review"}</Text>
      </Pressable>
    );
  }
  return (
    <View style={[styles.alert, { backgroundColor: lime }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Review: ${approval.title}`}
        onPress={onReview}
        style={styles.alertText}
      >
        <View style={styles.grow}>
          <Text style={[typography("caption"), soft]}>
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
      {answer?.problem ? (
        <Text accessibilityRole="alert" style={[typography("bodyStrong"), { color: ink }]}>
          {answer.problem}
        </Text>
      ) : null}
      <View style={styles.alertActions}>
        <Button
          kind="inkOutline"
          label="Deny"
          disabled={isSending}
          onPress={() => onAnswer("deny")}
          outerStyle={styles.alertDeny}
        />
        <Button
          kind="ink"
          label={isSending ? "Sending…" : mustReview ? openLabel(approval) : "Allow once"}
          disabled={isSending}
          onPress={() => (mustReview ? onReview() : onAnswer("allow_once"))}
          outerStyle={styles.grow}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  center: {
    alignItems: "center",
    justifyContent: "center",
    gap: 20,
  },
  grow: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingLeft: 6,
    paddingRight: 8,
    paddingBottom: 8,
  },
  mode: {
    minHeight: 44,
    justifyContent: "center",
  },
  trash: {
    width: 36,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  pill: {
    borderRadius: tokens.radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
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
  link: {
    paddingHorizontal: 20,
    paddingBottom: 8,
  },
  top: {
    alignItems: "center",
    gap: 12,
    paddingVertical: 8,
  },
  newsOuter: {
    position: "absolute",
    alignSelf: "center",
    bottom: 8,
  },
  news: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: tokens.radius.pill,
  },
});
