import type { AgentKind } from "@cockpit/protocol";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import type { ScrollViewInstance } from "react-native";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { palette } from "../theme/tokens.ts";
import { AgentLogo } from "./AgentLogo.tsx";
import { AmbientBackground } from "./AmbientBackground.tsx";
import { typography } from "./colors.ts";
import { PressableScale } from "./PressableScale.tsx";

const AGENTS: Array<{ key: AgentKind; label: string }> = [
  { key: "pi", label: "PI" },
  { key: "codex", label: "CODEX" },
  { key: "claude", label: "CLAUDE" },
];

function StepLabel({ step, label }: { step: string; label: string; mode?: "dark" | "light" }) {
  const colors = palette("dark");
  return (
    <View style={styles.stepRow}>
      <View style={[styles.stepNum, { backgroundColor: colors["status.needsYou"] }]}>
        <Text style={[typography("chip"), { color: colors["primary.fg"] }]}>{step}</Text>
      </View>
      <Text style={[typography("chip"), { color: colors["text.primary"] }]}>{label}</Text>
      <View style={[styles.rule, { backgroundColor: colors["border.hairline"] }]} />
    </View>
  );
}

export function NewSessionScreen() {
  const router = useRouter();
  const colors = palette("dark");
  const [agent, setAgent] = useState<AgentKind>("pi");
  const scrollRef = useRef<ScrollViewInstance>(null);
  const lime = colors["status.needsYou"];
  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: colors["bg.canvas"] }]}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <AmbientBackground />
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={[typography("chip"), { color: lime }]}>NEW SESSION / 01</Text>
          <Text style={[styles.title, { color: colors["text.primary"] }]}>START A RUN</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cancel"
          onPress={() => router.back()}
          style={[styles.cancel, { borderColor: colors["border.strong"] }]}
        >
          <Text style={[typography("chip"), { color: colors["text.secondary"] }]}>CANCEL</Text>
        </Pressable>
      </View>
      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
      >
        <StepLabel step="01" label="AGENT" />
        <View style={styles.tiles}>
          {AGENTS.map((a) => {
            const selected = a.key === agent;
            return (
              <Pressable
                key={a.key}
                accessibilityRole="button"
                accessibilityLabel={`Choose ${a.label}`}
                onPress={() => setAgent(a.key)}
                style={[
                  styles.tile,
                  {
                    backgroundColor: selected ? colors["bg.surface2"] : colors["bg.surface"],
                    borderColor: selected ? lime : colors["border.hairline"],
                    borderWidth: selected ? 2 : 1,
                  },
                ]}
              >
                <AgentLogo agent={a.key} size={24} />
                <Text
                  style={[
                    typography("chip"),
                    { color: selected ? colors["text.primary"] : colors["text.secondary"] },
                  ]}
                >
                  {a.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <StepLabel step="02" label="REPOSITORY" />
        <Pressable
          style={[
            styles.panel,
            { backgroundColor: colors["bg.surface"], borderColor: colors["border.hairline"] },
          ]}
        >
          <View style={styles.panelRow}>
            <View style={styles.panelText}>
              <Text style={[typography("chip"), { color: colors["text.tertiary"] }]}>
                ACTIVE REPO
              </Text>
              <Text style={[typography("bodyStrong"), { color: colors["text.primary"] }]}>
                crypt
              </Text>
              <Text style={[typography("chip"), { color: colors["text.secondary"] }]}>
                ~/Documents/Code/crypt
              </Text>
            </View>
            <View style={[styles.tag, { borderColor: colors["border.strong"] }]}>
              <Text style={[typography("chip"), { color: colors["text.secondary"] }]}>MAIN</Text>
            </View>
            <Text style={[typography("body"), { color: colors["text.tertiary"] }]}>›</Text>
          </View>
        </Pressable>

        <StepLabel step="03" label="MODEL / THINKING" />
        <Pressable
          style={[
            styles.panel,
            { backgroundColor: colors["bg.surface"], borderColor: colors["border.hairline"] },
          ]}
        >
          <View style={styles.panelRow}>
            <View style={styles.panelText}>
              <Text style={[typography("chip"), { color: colors["text.tertiary"] }]}>MODEL</Text>
              <Text style={[typography("bodyStrong"), { color: colors["text.primary"] }]}>
                Claude Fable 5
              </Text>
              <Text style={[typography("chip"), { color: colors["text.secondary"] }]}>
                THINKING HIGH / 1M CTX
              </Text>
            </View>
            <Text style={[typography("body"), { color: colors["text.tertiary"] }]}>›</Text>
          </View>
        </Pressable>

        <StepLabel step="04" label="PROMPT" />
        <TextInput
          multiline
          placeholder="Describe the task…"
          placeholderTextColor={colors["text.tertiary"]}
          accessibilityLabel="Initial prompt"
          onFocus={() => {
            setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120);
            setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 380);
          }}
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
          <Text style={[typography("chip"), { color: colors["text.tertiary"] }]}>
            ⌨ USE KEYBOARD DICTATION
          </Text>
          <PressableScale
            onPress={() => router.back()}
            accessibilityLabel="Start session"
            style={[styles.start, { backgroundColor: lime }]}
          >
            <Text style={[styles.startText, { color: colors["primary.fg"] }]}>START →</Text>
          </PressableScale>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    paddingTop: 54,
  },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 8,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  headerLeft: {
    gap: 4,
  },
  title: {
    fontSize: 34,
    lineHeight: 36,
    fontWeight: "800",
    letterSpacing: -1,
  },
  cancel: {
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 16,
    paddingBottom: 40,
  },
  stepRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 20,
    marginBottom: 8,
  },
  stepNum: {
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  rule: {
    flex: 1,
    height: 1,
  },
  tiles: {
    flexDirection: "row",
    gap: 8,
  },
  tile: {
    flex: 1,
    alignItems: "center",
    gap: 6,
    paddingVertical: 14,
  },
  tileGlyph: {
    fontSize: 18,
  },
  panel: {
    borderWidth: 1,
  },
  panelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
  },
  panelText: {
    flex: 1,
    gap: 2,
  },
  tag: {
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  prompt: {
    minHeight: 110,
    borderWidth: 1,
    padding: 12,
    fontSize: 15,
    lineHeight: 22,
    textAlignVertical: "top",
    fontFamily: "Menlo",
  },
  bottomRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 20,
  },
  start: {
    paddingHorizontal: 22,
    height: 46,
    alignItems: "center",
    justifyContent: "center",
  },
  startText: {
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: 1.2,
  },
});
