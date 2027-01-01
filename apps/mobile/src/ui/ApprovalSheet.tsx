import type { Approval, ApprovalDecision } from "@cockpit/protocol";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { palette } from "../theme/tokens.ts";
import { AgentBadge } from "./AgentBadge.tsx";
import { typography, withAlpha } from "./colors.ts";
import { PressableScale } from "./PressableScale.tsx";
import { RiskChip } from "./RiskChip.tsx";

export interface ApprovalSheetProps {
  approval: Approval;
  mode?: "dark" | "light";
  onResolve?: (decision: ApprovalDecision, message?: string) => void;
}

/** Approval ticket: lime signal bar, hard panels, heavy mono labels. */
export function ApprovalSheet({ approval, mode = "dark", onResolve }: ApprovalSheetProps) {
  const colors = palette(mode);
  const [denyOpen, setDenyOpen] = useState(false);
  const [denyText, setDenyText] = useState("");
  const lime = colors["status.needsYou"];
  const ink = colors["primary.fg"];
  return (
    <View
      style={[
        styles.sheet,
        { backgroundColor: colors["bg.surface"], borderColor: colors["border.strong"] },
      ]}
    >
      <View style={[styles.signalBar, { backgroundColor: lime }]} />
      <View style={styles.inner}>
        <View style={styles.header}>
          <View style={[styles.signalBox, { backgroundColor: lime, borderColor: lime }]}>
            <Text style={[styles.bang, { color: ink }]}>!</Text>
          </View>
          <View style={styles.headerText}>
            <Text style={[typography("chip"), { color: lime }]}>
              APPROVAL REQUIRED / {approval.kind.replace("_", " ").toUpperCase()}
            </Text>
            <Text style={[styles.title, { color: colors["text.primary"] }]}>{approval.title}</Text>
            <View style={styles.metaRow}>
              <AgentBadge agent={approval.agent} size={20} mode={mode} />
              <Text style={[typography("chip"), { color: colors["text.secondary"] }]}>
                {approval.cwd ?? "repo"}
              </Text>
            </View>
          </View>
        </View>

        {approval.risk.length > 0 ? (
          <View style={styles.riskRow}>
            {approval.risk.map((risk) => (
              <RiskChip key={risk} risk={risk} mode={mode} />
            ))}
          </View>
        ) : null}

        {approval.command ? (
          <View
            style={[
              styles.commandBox,
              { backgroundColor: colors["bg.canvas"], borderColor: colors["border.hairline"] },
            ]}
          >
            <View style={[styles.commandHeader, { borderBottomColor: colors["border.hairline"] }]}>
              <Text style={[typography("chip"), { color: lime }]}>$ COMMAND</Text>
              <Text style={[typography("chip"), { color: colors["text.tertiary"] }]}>
                READ ONLY
              </Text>
            </View>
            <Text
              selectable
              style={[styles.commandText, typography("code"), { color: colors["text.primary"] }]}
            >
              {approval.command}
            </Text>
          </View>
        ) : null}

        {approval.message ? (
          <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
            <Text style={{ color: colors["text.tertiary"] }}>WHY / </Text>
            {approval.message}
          </Text>
        ) : null}

        <View style={[styles.trustRow, { borderColor: colors["border.hairline"] }]}>
          <View style={[styles.lockSquare, { borderColor: colors["text.tertiary"] }]} />
          <Text style={[typography("chip"), { color: colors["text.tertiary"] }]}>
            TRUSTED ONCE — REVIEW OUTPUT IN SESSION
          </Text>
        </View>

        <PressableScale
          onPress={() => onResolve?.("allow_once")}
          accessibilityLabel="Allow once"
          style={[styles.primary, { backgroundColor: lime }]}
        >
          <Text style={[typography("button"), styles.btnText, { color: ink }]}>ALLOW ONCE</Text>
        </PressableScale>

        <View style={styles.secondaryRow}>
          <PressableScale
            onPress={() => onResolve?.("allow_always")}
            accessibilityLabel="Always allow in this repo"
            outerStyle={styles.halfOuter}
            style={[
              styles.secondary,
              { backgroundColor: colors["bg.surface2"], borderColor: colors["border.strong"] },
            ]}
          >
            <Text style={[typography("chip"), styles.btnText, { color: colors["text.primary"] }]}>
              ALWAYS IN REPO
            </Text>
          </PressableScale>
          <PressableScale
            onPress={() => onResolve?.("deny")}
            accessibilityLabel="Deny"
            outerStyle={styles.halfOuter}
            style={[styles.secondary, { borderColor: withAlpha("#FF5A3C", 0.6) }]}
          >
            <Text style={[typography("chip"), styles.btnText, { color: colors["danger.fg"] }]}>
              DENY
            </Text>
          </PressableScale>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Deny with a message"
          onPress={() => setDenyOpen((v) => !v)}
          style={styles.denyToggle}
        >
          <Text style={[typography("chip"), { color: colors["text.secondary"] }]}>
            {denyOpen ? "▾" : "▸"} DENY WITH A MESSAGE
          </Text>
        </Pressable>
        {denyOpen ? (
          <View style={styles.denyArea}>
            <TextInput
              value={denyText}
              onChangeText={setDenyText}
              placeholder="Reason for the agent…"
              placeholderTextColor={colors["text.tertiary"]}
              accessibilityLabel="Denial message"
              style={[
                styles.input,
                {
                  backgroundColor: colors["bg.canvas"],
                  borderColor: colors["border.strong"],
                  color: colors["text.primary"],
                },
              ]}
            />
            <PressableScale
              onPress={() => onResolve?.("deny_with_message", denyText)}
              accessibilityLabel="Send denial"
              style={[
                styles.smallDanger,
                { backgroundColor: colors["danger.bg"], borderColor: colors["danger.border"] },
              ]}
            >
              <Text style={[typography("chip"), styles.btnText, { color: colors["danger.fg"] }]}>
                SEND DENIAL
              </Text>
            </PressableScale>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    overflow: "hidden",
  },
  signalBar: {
    height: 5,
  },
  inner: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 28,
    gap: 12,
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  signalBox: {
    width: 42,
    height: 42,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  bang: {
    fontSize: 24,
    fontWeight: "900",
    lineHeight: 28,
  },
  headerText: {
    flex: 1,
    gap: 3,
  },
  title: {
    fontSize: 24,
    lineHeight: 28,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  riskRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  commandBox: {
    borderWidth: 1,
  },
  commandHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderBottomWidth: 1,
  },
  commandText: {
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  trustRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderStyle: "dashed",
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  lockSquare: {
    width: 8,
    height: 8,
    borderWidth: 1,
  },
  primary: {
    height: 52,
    alignItems: "center",
    justifyContent: "center",
  },
  btnText: {
    letterSpacing: 1.2,
  },
  secondaryRow: {
    flexDirection: "row",
    gap: 8,
  },
  halfOuter: {
    flex: 1,
  },
  secondary: {
    height: 46,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  denyToggle: {
    paddingVertical: 4,
  },
  denyArea: {
    gap: 8,
  },
  input: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  smallDanger: {
    alignSelf: "flex-start",
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
});
