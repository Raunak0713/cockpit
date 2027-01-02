import type { Session } from "@cockpit/protocol";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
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
import { live, useLive } from "../state/app-live.ts";
import { type Answer, NEW_CHAT, type NewChat } from "../state/live.ts";
import {
  type Choices,
  lastModel,
  priceText,
  sortFolders,
  sortModels,
  THINKING,
  type Thinking,
} from "../state/new-chat.ts";
import { palette, tokens } from "../theme/tokens.ts";
import { Button } from "./Button.tsx";
import { ChoicePicker } from "./ChoicePicker.tsx";
import { typography } from "./colors.ts";
import { startLabel } from "./copy.ts";
import { Icon } from "./Icon.tsx";
import { PressableScale } from "./PressableScale.tsx";
import { SectionHeader } from "./SectionHeader.tsx";
import { Skeleton } from "./Skeleton.tsx";
import { useScreenInsets } from "./use-screen-insets.ts";

export function NewSessionScreen() {
  const router = useRouter();
  const { phase, ...state } = useLive(({ phase, choices, starting, app }) => ({
    ...{ phase, choices, starting, sessions: app.sessions },
  }));
  useEffect(() => {
    if (phase === "paired") void live.loadChoices();
  }, [phase]);
  return (
    <NewSessionView
      {...state}
      draft={live.drafts.get(NEW_CHAT)}
      onDraft={(text) => void live.drafts.set(NEW_CHAT, text)}
      onCancel={() => (router.canGoBack() ? router.back() : router.replace("/"))}
      onTryAgain={() => void live.loadChoices()}
      onStart={async (chat) => {
        const id = await live.startChat(chat);
        if (id) router.replace(`/session/${id}`);
      }}
    />
  );
}

export interface NewSessionViewProps {
  choices: Choices | null;
  starting: Answer | null;
  sessions: Record<string, Session>;
  draft?: string;
  onDraft: (text: string) => void;
  onCancel: () => void;
  onTryAgain: () => void;
  onStart: (chat: NewChat) => void;
}

/** The task comes first. Below it, what the last chat used is already picked. */
export function NewSessionView({
  choices,
  starting,
  sessions,
  draft = "",
  ...on
}: NewSessionViewProps) {
  const insets = useScreenInsets();
  const colors = palette("dark");
  const [prompt, setPrompt] = useState(draft);
  const [path, setPath] = useState<string>();
  const [modelId, setModelId] = useState<string>();
  const [thinking, setThinking] = useState<Thinking>("high");

  const chats = Object.values(sessions);
  const { folders = [], models = [], state = "loading", problem } = choices ?? {};
  const sorted = sortFolders(folders, chats);
  const isRecent = chats.some(({ cwd }) => cwd === sorted[0]?.path);
  const folder = sorted.find((each) => each.path === path) ?? (isRecent ? sorted[0] : undefined);
  const model = models.find(({ id }) => id === modelId) ?? lastModel(models, chats, folder?.path);
  const isSending = starting?.isSending === true;
  const missing =
    prompt.trim() === ""
      ? "Describe the task to start"
      : state !== "ready"
        ? "Waiting for your Mac"
        : !folder
          ? "Pick a folder to start"
          : !model
            ? "Pick a model to start"
            : null;
  const label = isSending ? "Starting…" : (missing ?? startLabel("pi", folder?.name ?? ""));

  const start = () => {
    if (!folder || !model) return;
    const level = model.thinks ? { thinking } : {};
    on.onStart({ cwd: folder.path, model: model.id, prompt: prompt.trim(), ...level });
  };

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: colors["bg.canvas"], paddingTop: insets.top }]}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <View style={styles.header}>
        <PressableScale accessibilityLabel="Cancel" onPress={on.onCancel} style={styles.close}>
          <Icon name="close" color={colors["text.primary"]} size={18} />
        </PressableScale>
        <Text
          accessibilityRole="header"
          style={[typography("bodyStrong"), { color: colors["text.primary"] }]}
        >
          New chat with pi
        </Text>
      </View>

      <ScrollView
        style={styles.grow}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        <TextInput
          multiline
          value={prompt}
          onChangeText={(text) => {
            setPrompt(text);
            on.onDraft(text);
          }}
          placeholder="What should it do?"
          placeholderTextColor={colors["text.tertiary"]}
          accessibilityLabel="Task for the agent"
          style={[styles.prompt, { color: colors["text.primary"] }]}
        />

        {state === "loading" ? (
          <View accessible accessibilityLabel="Loading folders and models" style={styles.loading}>
            <Skeleton width="60%" />
            <Skeleton width="85%" />
          </View>
        ) : null}
        {state === "failed" ? (
          <View style={styles.loading}>
            <Text style={[typography("body"), { color: colors["text.secondary"] }]}>
              Your folders and models could not be loaded. {problem}
            </Text>
            <Button label="Try again" onPress={on.onTryAgain} />
          </View>
        ) : null}
        {state === "ready" ? (
          <>
            <SectionHeader label="Folder" />
            <ChoicePicker
              what="folder"
              choices={sorted.map((each) => ({
                ...{ id: each.path, title: each.name },
                detail: each.branch ? `${each.branch} · ${each.path}` : each.path,
              }))}
              selected={folder?.path}
              onSelect={setPath}
            />

            <SectionHeader label="Model" />
            <ChoicePicker
              what="model"
              choices={sortModels(models).map((each) => ({
                ...{ id: each.id, title: each.name },
                detail: `${each.provider} · ${priceText(each)}`,
              }))}
              selected={model?.id}
              onSelect={setModelId}
            />
          </>
        ) : null}

        {model?.thinks ? (
          <>
            <SectionHeader label="Thinking" />
            <View
              accessibilityRole="radiogroup"
              style={[styles.segments, { backgroundColor: colors["bg.surface"] }]}
            >
              {THINKING.map((level) => {
                const selected = level === thinking;
                const name = `${level.charAt(0).toUpperCase()}${level.slice(1)}`;
                return (
                  <Pressable
                    key={level}
                    accessibilityRole="radio"
                    accessibilityLabel={`${name} thinking`}
                    accessibilityState={{ checked: selected }}
                    onPress={() => setThinking(level)}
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
                      {name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : null}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom }]}>
        {starting?.problem ? (
          <Text
            accessibilityRole="alert"
            style={[typography("caption"), styles.note, { color: colors["danger.fg"] }]}
          >
            The chat was not started. {starting.problem}
          </Text>
        ) : model ? (
          <Text style={[typography("caption"), styles.note, { color: colors["text.secondary"] }]}>
            {model.name} from {model.provider}. {priceText(model)}.
          </Text>
        ) : null}
        <Button
          kind="signal"
          label={label}
          disabled={missing !== null || isSending}
          onPress={start}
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
  loading: {
    gap: 12,
    paddingTop: 28,
  },
  grow: {
    flex: 1,
  },
  strong: {
    fontWeight: "600",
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
  note: {
    textAlign: "center",
    paddingBottom: 10,
  },
});
