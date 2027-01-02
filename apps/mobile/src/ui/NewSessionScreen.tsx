import type { AgentKind } from "@cockpit/protocol";
import { useRouter } from "expo-router";
import { useState } from "react";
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
import { mockRepos } from "../state/mock.ts";
import { palette, tokens } from "../theme/tokens.ts";
import { AgentLogo } from "./AgentLogo.tsx";
import { Button } from "./Button.tsx";
import { agentMeta, typography, withAlpha } from "./colors.ts";
import { startLabel } from "./copy.ts";
import { Icon } from "./Icon.tsx";
import { PressableScale } from "./PressableScale.tsx";
import { SectionHeader } from "./SectionHeader.tsx";
import { useScreenInsets } from "./use-screen-insets.ts";

const AGENTS: AgentKind[] = ["pi", "codex", "claude"];
/** Sample names until the daemon lists real models. */
const MODELS: Record<AgentKind, string> = {
  pi: "Claude Fable 5",
  codex: "Default model",
  claude: "Default model",
};
const EFFORTS = ["Low", "Medium", "High"] as const;

/** The task comes first. Everything below it already has a sensible choice made. */
export function NewSessionScreen() {
  const router = useRouter();
  const insets = useScreenInsets();
  const colors = palette("dark");
  const [prompt, setPrompt] = useState("");
  const [agent, setAgent] = useState<AgentKind>("pi");
  const [repoId, setRepoId] = useState(mockRepos[0]?.id);
  const [effort, setEffort] = useState<(typeof EFFORTS)[number]>("High");
  const repo = mockRepos.find((r) => r.id === repoId);
  const empty = prompt.trim() === "";
  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: colors["bg.canvas"], paddingTop: insets.top }]}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <View style={styles.header}>
        <PressableScale
          accessibilityLabel="Cancel"
          onPress={() => router.back()}
          style={styles.close}
        >
          <Icon name="close" color={colors["text.primary"]} size={18} />
        </PressableScale>
        <Text
          accessibilityRole="header"
          style={[typography("bodyStrong"), { color: colors["text.primary"] }]}
        >
          New session
        </Text>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
          This is a preview with sample folders. It doesn't start anything on your Mac yet.
        </Text>
        <TextInput
          multiline
          value={prompt}
          onChangeText={setPrompt}
          placeholder="What should it do?"
          placeholderTextColor={colors["text.tertiary"]}
          accessibilityLabel="Task for the agent"
          style={[styles.prompt, { color: colors["text.primary"] }]}
        />

        <SectionHeader label="Agent" />
        <View style={styles.tiles} accessibilityRole="radiogroup">
          {AGENTS.map((key) => {
            const selected = key === agent;
            const { label, accentKey } = agentMeta(key);
            const accent = colors[accentKey];
            return (
              <PressableScale
                key={key}
                accessibilityRole="radio"
                accessibilityLabel={label}
                selected={selected}
                onPress={() => setAgent(key)}
                outerStyle={styles.grow}
                style={[
                  styles.tile,
                  {
                    backgroundColor: selected ? withAlpha(accent, 0.18) : colors["bg.surface"],
                    borderColor: selected ? accent : "transparent",
                  },
                ]}
              >
                <AgentLogo agent={key} size={26} />
                <Text
                  style={[
                    typography("caption"),
                    styles.strong,
                    { color: selected ? colors["text.primary"] : colors["text.secondary"] },
                  ]}
                >
                  {label}
                </Text>
              </PressableScale>
            );
          })}
        </View>

        <SectionHeader label="Repo" />
        <View
          accessibilityRole="radiogroup"
          style={[styles.group, { backgroundColor: colors["bg.surface"] }]}
        >
          {mockRepos.map((r) => {
            const selected = r.id === repoId;
            return (
              <Pressable
                key={r.id}
                accessibilityRole="radio"
                accessibilityLabel={r.name}
                accessibilityState={{ checked: selected }}
                onPress={() => setRepoId(r.id)}
                style={styles.repo}
              >
                <View style={styles.grow}>
                  <Text style={[typography("bodyStrong"), { color: colors["text.primary"] }]}>
                    {r.name}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[typography("codeSmall"), { color: colors["text.tertiary"] }]}
                  >
                    {r.path}
                  </Text>
                </View>
                {selected ? <Icon name="check" color={colors["text.primary"]} size={17} /> : null}
              </Pressable>
            );
          })}
        </View>

        <SectionHeader label="Thinking" right={MODELS[agent]} />
        <View
          accessibilityRole="radiogroup"
          style={[styles.segments, { backgroundColor: colors["bg.surface"] }]}
        >
          {EFFORTS.map((level) => {
            const selected = level === effort;
            return (
              <Pressable
                key={level}
                accessibilityRole="radio"
                accessibilityLabel={`${level} thinking`}
                accessibilityState={{ checked: selected }}
                onPress={() => setEffort(level)}
                style={[
                  styles.segment,
                  { backgroundColor: selected ? colors["bg.surface3"] : "transparent" },
                ]}
              >
                <Text
                  style={[
                    typography("caption"),
                    styles.strong,
                    { color: selected ? colors["text.primary"] : colors["text.secondary"] },
                  ]}
                >
                  {level}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom }]}>
        <Button
          kind="signal"
          label={empty ? "Describe the task to start" : startLabel(agent, repo?.name ?? "repo")}
          disabled={empty}
          onPress={() => router.back()}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 6,
  },
  close: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 20,
    paddingBottom: 24,
  },
  prompt: {
    minHeight: 128,
    paddingTop: 16,
    fontSize: 24,
    lineHeight: 31,
    fontWeight: "600",
    letterSpacing: -0.5,
    textAlignVertical: "top",
  },
  grow: {
    flex: 1,
  },
  strong: {
    fontWeight: "600",
  },
  tiles: {
    flexDirection: "row",
    gap: 8,
  },
  tile: {
    alignItems: "center",
    gap: 8,
    paddingVertical: 16,
    borderRadius: tokens.radius.card,
    borderWidth: 1.5,
  },
  group: {
    borderRadius: tokens.radius.card,
    paddingVertical: 4,
  },
  repo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 60,
    paddingHorizontal: 16,
  },
  segments: {
    flexDirection: "row",
    borderRadius: tokens.radius.card,
    padding: 3,
  },
  segment: {
    flex: 1,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: tokens.radius.card - 3,
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 10,
  },
});
