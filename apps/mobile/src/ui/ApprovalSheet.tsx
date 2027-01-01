import type { Approval, ApprovalDecision } from "@cockpit/protocol";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { palette, tokens } from "../theme/tokens.ts";
import { AgentBadge } from "./AgentBadge.tsx";
import { CodeBlock } from "./CodeBlock.tsx";
import { typography, withAlpha } from "./colors.ts";
import { RiskChip } from "./RiskChip.tsx";

export interface ApprovalSheetProps {
  approval: Approval;
  mode?: "dark" | "light";
  onResolve?: (decision: ApprovalDecision, message?: string) => void;
}

export function ApprovalSheet({ approval, mode = "dark", onResolve }: ApprovalSheetProps) {
  const colors = palette(mode);
  const [denyOpen, setDenyOpen] = useState(false);
  const [denyText, setDenyText] = useState("");
  return (
    <View
      style={[
        styles.sheet,
        { backgroundColor: colors["bg.surface3"], borderColor: colors["border.hairline"] },
      ]}
    >
      <View style={[styles.grabber, { backgroundColor: colors["border.strong"] }]} />
      <View style={styles.header}>
        <AgentBadge agent={approval.agent} size={40} mode={mode} />
        <View style={styles.headerText}>
          <Text style={[typography("bodyStrong"), { color: colors["text.primary"] }]}>
            {approval.title}
          </Text>
          <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
            {approval.cwd ?? "repo"} · {approval.kind.replace("_", " ")}
          </Text>
        </View>
      </View>

      <View style={styles.riskRow}>
        {approval.risk.map((risk) => (
          <RiskChip key={risk} risk={risk} mode={mode} />
        ))}
      </View>

      {approval.command ? <CodeBlock code={approval.command} mode={mode} maxLines={4} /> : null}
      {approval.message ? (
        <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
          Why: {approval.message}
        </Text>
      ) : null}
      <Text style={[typography("caption"), { color: colors["text.tertiary"] }]}>
        Trusted once. You can review the output in the session.
      </Text>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Allow once"
        onPress={() => onResolve?.("allow_once")}
        style={[styles.primary, { backgroundColor: colors["primary.bg"] }]}
      >
        <Text style={[typography("button"), { color: colors["primary.fg"] }]}>Allow once</Text>
      </Pressable>

      <View style={styles.secondaryRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Always allow in this repo"
          onPress={() => onResolve?.("allow_always")}
          style={[styles.secondary, { backgroundColor: colors["secondary.bg"] }]}
        >
          <Text style={[typography("button"), { color: colors["secondary.fg"] }]}>
            Always in repo
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Deny"
          onPress={() => onResolve?.("deny")}
          style={[
            styles.secondary,
            {
              backgroundColor: colors["danger.bg"],
              borderColor: colors["danger.border"],
            },
          ]}
        >
          <Text style={[typography("button"), { color: colors["danger.fg"] }]}>Deny</Text>
        </Pressable>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Deny with a message"
        onPress={() => setDenyOpen((v) => !v)}
      >
        <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
          {denyOpen ? "▾" : "▸"} Deny with a message…
        </Text>
      </Pressable>
      {denyOpen ? (
        <View style={styles.denyArea}>
          <TextInput
            value={denyText}
            onChangeText={setDenyText}
            placeholder="Tell the agent why…"
            placeholderTextColor={colors["text.tertiary"]}
            accessibilityLabel="Denial message"
            style={[
              styles.input,
              {
                backgroundColor: colors["bg.surface2"],
                borderColor: colors["border.hairline"],
                color: colors["text.primary"],
              },
            ]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send denial"
            onPress={() => onResolve?.("deny_with_message", denyText)}
            style={[
              styles.smallDanger,
              { backgroundColor: withAlpha(colors["status.error"], 0.16) },
            ]}
          >
            <Text style={[typography("chip"), { color: colors["danger.fg"] }]}>Send deny</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    borderTopLeftRadius: tokens.radius.sheet,
    borderTopRightRadius: tokens.radius.sheet,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 28,
    gap: 12,
  },
  grabber: {
    alignSelf: "center",
    width: 36,
    height: 4,
    borderRadius: 999,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  riskRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  primary: {
    height: 52,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryRow: {
    flexDirection: "row",
    gap: 10,
  },
  secondary: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "transparent",
  },
  denyArea: {
    gap: 8,
  },
  input: {
    borderRadius: tokens.radius.cardSmall,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  smallDanger: {
    alignSelf: "flex-start",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
});
