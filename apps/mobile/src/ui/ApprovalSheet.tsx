import type { Approval, ApprovalDecision } from "@cockpit/protocol";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { palette, tokens } from "../theme/tokens.ts";
import { AgentBadge } from "./AgentBadge.tsx";
import { typography, withAlpha } from "./colors.ts";
import { PressableScale } from "./PressableScale.tsx";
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
  const amber = colors["status.needsYou"];
  return (
    <View
      style={[
        styles.sheet,
        { backgroundColor: colors["bg.surface3"], borderColor: colors["border.strong"] },
      ]}
    >
      <View style={[styles.grabber, { backgroundColor: colors["border.strong"] }]} />
      <View style={styles.header}>
        <View
          style={[
            styles.shield,
            { backgroundColor: withAlpha(amber, 0.14), borderColor: withAlpha(amber, 0.35) },
          ]}
        >
          <Text style={{ color: amber, fontSize: 18, fontWeight: "700" }}>!</Text>
        </View>
        <View style={styles.headerText}>
          <Text style={[typography("title2"), { color: colors["text.primary"] }]}>
            {approval.title}
          </Text>
          <View style={styles.headerMetaRow}>
            <AgentBadge agent={approval.agent} size={20} mode={mode} />
            <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
              {approval.agent} · {approval.cwd ?? "repo"}
            </Text>
          </View>
        </View>
      </View>

      {approval.risk.length > 0 ? (
        <View style={styles.riskRow}>
          {approval.risk.map((risk) => (
            <RiskChip key={risk} risk={risk} mode={mode} />
          ))}
          <View style={styles.riskSpacer} />
          <Text style={[typography("chip"), { color: colors["text.tertiary"] }]}>
            {approval.kind.replace("_", " ").toUpperCase()}
          </Text>
        </View>
      ) : null}

      {approval.command ? (
        <View
          style={[
            styles.commandBox,
            { backgroundColor: colors["bg.surface2"], borderColor: colors["border.hairline"] },
          ]}
        >
          <View style={styles.commandHeader}>
            <Text style={[typography("chip"), { color: colors["text.tertiary"] }]}>COMMAND</Text>
            <Text style={[typography("chip"), { color: colors["text.tertiary"] }]}>read-only preview</Text>
          </View>
          <Text selectable style={[typography("code"), { color: colors["text.primary"] }]}>
            {approval.command}
          </Text>
        </View>
      ) : null}

      {approval.message ? (
        <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
          Why: {approval.message}
        </Text>
      ) : null}

      <View style={styles.trustRow}>
        <View
          style={[
            styles.lockPill,
            { backgroundColor: colors["bg.surface2"], borderColor: colors["border.hairline"] },
          ]}
        >
          <Text style={{ color: colors["text.tertiary"], fontSize: 10 }}>●</Text>
          <Text style={[typography("caption"), { color: colors["text.tertiary"] }]}>
            Trusted once — review output in the session
          </Text>
        </View>
      </View>

      <PressableScale
        onPress={() => onResolve?.("allow_once")}
        accessibilityLabel="Allow once"
        style={[styles.primary, { backgroundColor: colors["primary.bg"] }]}
      >
        <Text style={[typography("button"), { color: colors["primary.fg"] }]}>Allow once</Text>
      </PressableScale>

      <View style={styles.secondaryRow}>
        <PressableScale
          onPress={() => onResolve?.("allow_always")}
          accessibilityLabel="Always allow in this repo"
          outerStyle={styles.secondaryOuter}
          style={[
            styles.secondary,
            {
              backgroundColor: colors["bg.surface2"],
              borderColor: colors["border.strong"],
            },
          ]}
        >
          <Text style={[typography("button"), { color: colors["secondary.fg"] }]}>
            Always in repo
          </Text>
        </PressableScale>
        <PressableScale
          onPress={() => onResolve?.("deny")}
          accessibilityLabel="Deny"
          outerStyle={styles.secondaryOuter}
          style={[
            styles.secondary,
            {
              backgroundColor: colors["danger.bg"],
              borderColor: colors["danger.border"],
            },
          ]}
        >
          <Text style={[typography("button"), { color: colors["danger.fg"] }]}>Deny</Text>
        </PressableScale>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Deny with a message"
        onPress={() => setDenyOpen((v) => !v)}
        style={styles.denyToggle}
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
          <PressableScale
            onPress={() => onResolve?.("deny_with_message", denyText)}
            accessibilityLabel="Send denial"
            style={[styles.smallDanger, { backgroundColor: withAlpha(colors["status.error"], 0.16) }]}
          >
            <Text style={[typography("chip"), { color: colors["danger.fg"] }]}>Send deny</Text>
          </PressableScale>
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
    paddingBottom: 30,
    gap: 12,
    overflow: "hidden",
    shadowColor: "#000000",
    shadowOpacity: 0.5,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -6 },
  },
  grabber: {
    alignSelf: "center",
    width: 36,
    height: 4,
    borderRadius: 999,
  },
  topGlow: {
    position: "absolute",
    top: -90,
    alignSelf: "center",
    width: 280,
    height: 180,
    borderRadius: 999,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  shield: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
  },
  headerText: {
    flex: 1,
    gap: 4,
  },
  headerMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  riskRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  riskSpacer: {
    flex: 1,
  },
  commandBox: {
    borderRadius: tokens.radius.cardSmall,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 6,
  },
  commandHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  trustRow: {
    flexDirection: "row",
  },
  lockPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  primary: {
    height: 54,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryRow: {
    flexDirection: "row",
    gap: 10,
  },
  secondaryOuter: {
    flex: 1,
  },
  secondary: {
    height: 46,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "transparent",
  },
  denyToggle: {
    paddingVertical: 2,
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
