import type { Approval, ResolveApprovalInput } from "@cockpit/protocol";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ScrollViewInstance } from "react-native";
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { answerFrom, type Form, fieldsOf } from "../state/answer-form.ts";
import { palette, tokens } from "../theme/tokens.ts";
import { reveal } from "../util/diff.ts";
import { AgentBadge } from "./AgentBadge.tsx";
import { AnswerFields } from "./AnswerFields.tsx";
import { Button } from "./Button.tsx";
import { agentMeta, typography } from "./colors.ts";
import {
  ALLOW_GUARD_MS,
  allowIsReady,
  askText,
  canAlwaysAllow,
  isHighRisk,
  needsValue,
  riskText,
  sortedRisks,
} from "./copy.ts";
import { FileChanges } from "./FileChanges.tsx";
import { HoldButton } from "./HoldButton.tsx";
import { useScreenInsets } from "./use-screen-insets.ts";

export interface ApprovalSheetProps {
  approval: Approval;
  mode?: "dark" | "light";
  /** What was already picked and typed here. */
  draft?: Form;
  onDraft?: (form: Form) => void;
  onResolve?: (answer: ResolveApprovalInput) => void;
}

/** Everything needed to decide, in reading order: who, what exactly, what it can do, then answer. */
export function ApprovalSheet({
  approval,
  mode = "dark",
  draft = {},
  onDraft,
  onResolve,
}: ApprovalSheetProps) {
  const colors = palette(mode);
  const insets = useScreenInsets();
  const [denyOpen, setDenyOpen] = useState(false);
  const [denyText, setDenyText] = useState("");
  const [form, setForm] = useState(draft);
  const body = useRef<ScrollViewInstance>(null);
  const writingAt = useRef<number | null>(null);
  const showWriting = useCallback(() => {
    if (writingAt.current === null) return;
    body.current?.scrollTo({ y: Math.max(0, writingAt.current - 40), animated: true });
  }, []);
  useEffect(() => {
    // Only then is it known how much room the keyboard leaves.
    const shown = Keyboard.addListener("keyboardDidShow", showWriting);
    return () => shown.remove();
  }, [showWriting]);
  const openedAt = useRef(Date.now());
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), ALLOW_GUARD_MS);
    return () => clearTimeout(timer);
  }, []);
  const allow = (decision: "allow_once" | "allow_always") => {
    if (allowIsReady(openedAt.current, Date.now())) onResolve?.({ decision });
  };
  const fields = fieldsOf(approval);
  const isQuestion = needsValue(approval);
  const answer = answerFrom(approval, form);
  const denyWhy = `${isQuestion ? "Don't answer, and" : "Deny and"} tell ${agentMeta(approval.agent).label} why`;
  const sendAnswer = () => {
    if (answer && allowIsReady(openedAt.current, Date.now())) onResolve?.(answer);
  };
  const risks = sortedRisks(approval);
  const highRisk = isHighRisk(approval);
  const agent = agentMeta(approval.agent).label;
  const facts = [
    { label: "Folder", value: approval.cwd, mono: true },
    { label: "Why", value: approval.reason ?? approval.message, mono: false },
  ].filter((fact) => fact.value);
  return (
    <View
      style={[
        styles.sheet,
        { backgroundColor: colors["bg.surface"], paddingBottom: insets.bottom + 8 },
      ]}
    >
      <View style={[styles.grabber, { backgroundColor: colors["border.strong"] }]} />
      <View style={styles.who}>
        <AgentBadge agent={approval.agent} size={28} mode={mode} />
        <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
          {askText(approval)}
        </Text>
      </View>
      <Text accessibilityRole="header" style={[styles.title, { color: colors["text.primary"] }]}>
        {reveal(approval.title)}
      </Text>

      <ScrollView
        ref={body}
        style={styles.body}
        contentContainerStyle={styles.bodyInner}
        keyboardShouldPersistTaps="handled"
      >
        {approval.command ? (
          <ScrollView
            nestedScrollEnabled
            style={[styles.command, { backgroundColor: colors["bg.canvas"] }]}
            contentContainerStyle={styles.commandInner}
          >
            <Text
              selectable
              style={[typography("code"), styles.commandText, { color: colors["text.primary"] }]}
            >
              {reveal(approval.command)}
            </Text>
          </ScrollView>
        ) : null}

        <View style={styles.risks}>
          {risks.map((risk) => {
            const serious = risk === "destructive" || risk === "opaque";
            return (
              <View key={risk} style={styles.riskRow}>
                <View
                  style={[
                    styles.riskDot,
                    { backgroundColor: serious ? colors["status.error"] : colors["text.tertiary"] },
                  ]}
                />
                <Text
                  style={[
                    typography(serious ? "bodyStrong" : "body"),
                    { color: serious ? colors["danger.fg"] : colors["text.primary"] },
                  ]}
                >
                  {riskText(risk)}
                </Text>
              </View>
            );
          })}
        </View>

        {approval.files?.length ? <FileChanges files={approval.files} mode={mode} /> : null}

        <AnswerFields
          fields={fields}
          title={approval.title}
          form={form}
          mode={mode}
          onChange={(next) => {
            setForm(next);
            onDraft?.(next);
          }}
          onWriting={(y) => {
            writingAt.current = y;
            showWriting();
          }}
        />

        {facts.map((fact) => (
          <View key={fact.label} style={styles.fact}>
            <Text
              style={[typography("caption"), styles.factLabel, { color: colors["text.tertiary"] }]}
            >
              {fact.label}
            </Text>
            <Text
              style={[
                typography(fact.mono ? "codeSmall" : "caption"),
                styles.grow,
                { color: colors["text.secondary"] },
              ]}
            >
              {fact.value}
            </Text>
          </View>
        ))}
      </ScrollView>

      <View style={styles.answers}>
        {isQuestion && !highRisk ? (
          <Button
            kind="signal"
            label="Send answer"
            disabled={!answer}
            onPress={sendAnswer}
            mode={mode}
          />
        ) : highRisk ? (
          <HoldButton
            label={isQuestion ? "Hold to send answer" : "Hold to allow once"}
            disabled={!ready || !answer}
            onConfirm={() => (isQuestion ? sendAnswer() : allow("allow_once"))}
            mode={mode}
          />
        ) : (
          <Button
            kind="signal"
            label="Allow once"
            onPress={() => allow("allow_once")}
            mode={mode}
          />
        )}
        <View style={styles.pair}>
          <Button
            kind="danger"
            label={isQuestion ? "Don't answer" : "Deny"}
            onPress={() => onResolve?.({ decision: "deny" })}
            outerStyle={styles.grow}
            mode={mode}
          />
          {canAlwaysAllow(approval) && !isQuestion ? (
            <Button
              kind="quiet"
              label="Always allow"
              accessibilityLabel="Always allow in this repo"
              onPress={() => allow("allow_always")}
              outerStyle={styles.grow}
              mode={mode}
            />
          ) : null}
        </View>
        {denyOpen ? (
          <View style={styles.reason}>
            <TextInput
              autoFocus
              value={denyText}
              onChangeText={setDenyText}
              placeholder={`Tell ${agent} what to do instead`}
              placeholderTextColor={colors["text.tertiary"]}
              accessibilityLabel="Denial message"
              style={[
                typography("body"),
                styles.input,
                { backgroundColor: colors["bg.surface2"], color: colors["text.primary"] },
              ]}
            />
            <Button
              kind="quiet"
              label="Send"
              accessibilityLabel="Deny and send the message"
              disabled={denyText.trim() === ""}
              onPress={() =>
                onResolve?.({ decision: "deny_with_message", message: denyText.trim() })
              }
              mode={mode}
            />
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={denyWhy}
            onPress={() => setDenyOpen(true)}
            style={styles.reasonLink}
          >
            <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
              {denyWhy}
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    flexShrink: 1,
    borderTopLeftRadius: tokens.radius.sheet,
    borderTopRightRadius: tokens.radius.sheet,
    paddingHorizontal: 20,
    paddingTop: 10,
    gap: 12,
  },
  grabber: {
    alignSelf: "center",
    width: 36,
    height: 4,
    borderRadius: 2,
    marginBottom: 6,
  },
  who: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  title: {
    fontSize: 28,
    lineHeight: 33,
    fontWeight: "800",
    letterSpacing: -0.8,
  },
  body: {
    flexGrow: 0,
    flexShrink: 1,
  },
  bodyInner: {
    gap: 12,
  },
  command: {
    flexGrow: 0,
    maxHeight: 180,
    borderRadius: tokens.radius.card,
  },
  commandInner: {
    padding: 16,
  },
  commandText: {
    fontSize: 15,
    lineHeight: 22,
  },
  risks: {
    gap: 4,
  },
  riskRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  riskDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  fact: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 10,
  },
  factLabel: {
    width: 48,
  },
  grow: {
    flex: 1,
  },
  answers: {
    gap: 8,
    marginTop: 8,
  },
  pair: {
    flexDirection: "row",
    gap: 8,
  },
  reason: {
    flexDirection: "row",
    gap: 8,
    marginTop: 4,
  },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 50,
    borderRadius: tokens.radius.input,
    paddingHorizontal: 16,
  },
  reasonLink: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
});
