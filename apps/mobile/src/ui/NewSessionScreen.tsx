import type { AgentKind } from "@cockpit/protocol";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { palette, tokens } from "../theme/tokens.ts";
import { AgentBadge } from "./AgentBadge.tsx";
import { AmbientBackground } from "./AmbientBackground.tsx";
import { Card } from "./Card.tsx";
import { typography, withAlpha } from "./colors.ts";
import { PressableScale } from "./PressableScale.tsx";

const AGENTS: AgentKind[] = ["pi", "codex", "claude"];

function StepLabel({ step, label }: { step: number; label: string }) {
  const colors = palette("dark");
  return (
    <View style={styles.stepRow}>
      <View
        style={[
          styles.stepNum,
          { backgroundColor: colors["bg.surface2"], borderColor: colors["border.hairline"] },
        ]}
      >
        <Text style={[typography("chip"), { color: colors["text.secondary"] }]}>{step}</Text>
      </View>
      <Text style={[styles.stepLabel, typography("chip"), { color: colors["text.tertiary"] }]}>
        {label}
      </Text>
    </View>
  );
}

export function NewSessionScreen() {
  const router = useRouter();
  const colors = palette("dark");
  const [agent, setAgent] = useState<AgentKind>("pi");
  const selectedAccent =
    agent === "pi"
      ? colors["accent.pi"]
      : agent === "codex"
        ? colors["accent.codex"]
        : colors["accent.claude"];
  return (
    <View style={[styles.screen, { backgroundColor: colors["bg.canvas"] }]}>
      <AmbientBackground />
      <View style={styles.header}>
        <View>
          <Text style={[typography("largeTitle"), styles.title, { color: colors["text.primary"] }]}>
            New session
          </Text>
          <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
            Agent → repo → prompt
          </Text>
        </View>
        <PressableScale
          onPress={() => router.back()}
          accessibilityLabel="Cancel"
          style={[
            styles.cancel,
            { backgroundColor: colors["bg.surface"], borderColor: colors["border.hairline"] },
          ]}
        >
          <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>Cancel</Text>
        </PressableScale>
      </View>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <StepLabel step={1} label="AGENT" />
        <View style={styles.tiles}>
          {AGENTS.map((a) => {
            const selected = a === agent;
            const accent = colors[a === "pi" ? "accent.pi" : a === "codex" ? "accent.codex" : "accent.claude"];
            return (
              <Pressable
                key={a}
                accessibilityRole="button"
                accessibilityLabel={`Choose ${a}`}
                onPress={() => setAgent(a)}
                style={[
                  styles.tile,
                  {
                    backgroundColor: selected ? withAlpha(accent, 0.1) : colors["bg.surface"],
                    borderColor: selected ? accent : colors["border.hairline"],
                    borderWidth: selected ? 1.5 : StyleSheet.hairlineWidth,
                  },
                ]}
              >
                <AgentBadge agent={a} size={28} mode="dark" />
                <Text
                  style={[
                    typography("bodyStrong"),
                    { color: selected ? colors["text.primary"] : colors["text.secondary"] },
                  ]}
                >
                  {a === "pi" ? "pi" : a === "codex" ? "Codex" : "Claude"}
                </Text>
                {selected ? (
                  <View
                    style={[styles.selectedDot, { backgroundColor: accent }]}
                  />
                ) : null}
              </Pressable>
            );
          })}
        </View>

        <StepLabel step={2} label="REPOSITORY" />
        <Card mode="dark" style={styles.rowCard}>
          <View style={styles.row}>
            <View
              style={[
                styles.iconSquare,
                { backgroundColor: colors["bg.surface2"], borderColor: colors["border.hairline"] },
              ]}
            >
              <Text style={{ color: colors["accent.codex"], fontSize: 14 }}>▤</Text>
            </View>
            <View style={styles.rowText}>
              <Text style={[typography("bodyStrong"), { color: colors["text.primary"] }]}>
                crypt
              </Text>
              <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
                ~/Documents/Code/crypt
              </Text>
            </View>
            <View
              style={[
                styles.branchPill,
                { backgroundColor: colors["bg.surface2"], borderColor: colors["border.hairline"] },
              ]}
            >
              <Text style={[typography("chip"), { color: colors["text.secondary"] }]}>main</Text>
            </View>
            <Text style={[typography("title2"), { color: colors["text.tertiary"] }]}>›</Text>
          </View>
        </Card>

        <StepLabel step={3} label="MODEL & THINKING" />
        <Card mode="dark" style={styles.rowCard}>
          <View style={styles.row}>
            <View
              style={[
                styles.iconSquare,
                { backgroundColor: colors["bg.surface2"], borderColor: colors["border.hairline"] },
              ]}
            >
              <Text style={{ color: selectedAccent, fontSize: 14 }}>✦</Text>
            </View>
            <View style={styles.rowText}>
              <Text style={[typography("bodyStrong"), { color: colors["text.primary"] }]}>
                Claude Fable 5
              </Text>
              <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
                thinking high · 1M ctx
              </Text>
            </View>
            <Text style={[typography("title2"), { color: colors["text.tertiary"] }]}>›</Text>
          </View>
        </Card>

        <StepLabel step={4} label="PROMPT" />
        <TextInput
          multiline
          placeholder="What should it do?"
          placeholderTextColor={colors["text.tertiary"]}
          accessibilityLabel="Initial prompt"
          style={[
            styles.prompt,
            {
              backgroundColor: colors["bg.surface"],
              borderColor: colors["border.hairline"],
              color: colors["text.primary"],
            },
          ]}
        />

        <View style={styles.bottomRow}>
          <View
            style={[
              styles.micPill,
              { backgroundColor: colors["bg.surface2"], borderColor: colors["border.hairline"] },
            ]}
          >
            <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
              ⌕ keyboard dictation
            </Text>
          </View>
          <PressableScale
            onPress={() => router.back()}
            accessibilityLabel="Start session"
            style={[styles.start, { backgroundColor: colors["primary.bg"] }]}
          >
            <Text style={[typography("button"), { color: colors["primary.fg"] }]}>Start →</Text>
          </PressableScale>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    paddingTop: 58,
  },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 8,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  title: {
    fontSize: 28,
    lineHeight: 32,
  },
  cancel: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  content: {
    paddingHorizontal: 16,
    paddingBottom: 44,
  },
  stepRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 18,
    marginBottom: 8,
  },
  stepNum: {
    width: 20,
    height: 20,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
  },
  stepLabel: {
    letterSpacing: 1.1,
  },
  tiles: {
    flexDirection: "row",
    gap: 10,
  },
  tile: {
    flex: 1,
    alignItems: "center",
    gap: 7,
    paddingVertical: 14,
    borderRadius: 16,
  },
  selectedDot: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 7,
    height: 7,
    borderRadius: 999,
  },
  rowCard: {
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  iconSquare: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
  },
  rowText: {
    flex: 1,
    gap: 1,
  },
  branchPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  prompt: {
    minHeight: 112,
    borderRadius: tokens.radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    fontSize: 16,
    lineHeight: 23,
    textAlignVertical: "top",
  },
  bottomRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 16,
  },
  micPill: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
  },
  start: {
    height: 46,
    paddingHorizontal: 24,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
});
