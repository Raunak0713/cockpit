import type { Approval, ResolveApprovalInput } from "@cockpit/protocol";
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { palette, tokens } from "../theme/tokens.ts";
import { AgentBadge } from "./AgentBadge.tsx";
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
import { HoldButton } from "./HoldButton.tsx";
import { useScreenInsets } from "./use-screen-insets.ts";

export interface ApprovalSheetProps {
  approval: Approval;
  mode?: "dark" | "light";
  onResolve?: (decision: ResolveApprovalInput["decision"], message?: string) => void;
}

/** Everything needed to decide, in reading order: who, what exactly, what it can do, then answer. */
export function ApprovalSheet({ approval, mode = "dark", onResolve }: ApprovalSheetProps) {
  const colors = palette(mode);
  const insets = useScreenInsets();
  const [denyOpen, setDenyOpen] = useState(false);
  const [denyText, setDenyText] = useState("");
  const openedAt = useRef(Date.now());
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), ALLOW_GUARD_MS);
    return () => clearTimeout(timer);
  }, []);
  const allow = (decision: "allow_once" | "allow_always") => {
    if (allowIsReady(openedAt.current, Date.now())) onResolve?.(decision);
  };
  const risks = sortedRisks(approval);
  const highRisk = isHighRisk(approval);
  const agent = agentMeta(approval.agent).label;
  const files = approval.files?.map(
    ({ path, additions = 0, deletions = 0 }) => `${path} (+${additions} −${deletions})`,
  );
  const facts = [
    { label: "Files", value: files?.join("\n"), mono: true },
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
        {approval.title}
      </Text>

      {approval.command ? (
        <ScrollView
          style={[styles.command, { backgroundColor: colors["bg.canvas"] }]}
          contentContainerStyle={styles.commandInner}
        >
          <Text
            selectable
            style={[typography("code"), styles.commandText, { color: colors["text.primary"] }]}
          >
            {approval.command}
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

      <View style={styles.answers}>
        {needsValue(approval) ? (
          <Text style={[typography("body"), { color: colors["text.primary"] }]}>
            This needs more than a yes, and the app can't send that yet. You can only deny it here.
          </Text>
        ) : highRisk ? (
          <HoldButton
            label="Hold to allow once"
            disabled={!ready}
            onConfirm={() => allow("allow_once")}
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
            label="Deny"
            onPress={() => onResolve?.("deny")}
            outerStyle={styles.grow}
            mode={mode}
          />
          {canAlwaysAllow(approval) ? (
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
              onPress={() => onResolve?.("deny_with_message", denyText.trim())}
              mode={mode}
            />
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Deny and tell ${agent} why`}
            onPress={() => setDenyOpen(true)}
            style={styles.reasonLink}
          >
            <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
              Deny and tell {agent} why
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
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
