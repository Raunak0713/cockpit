import type { Session, SetModelRequest } from "@cockpit/protocol";
import { useRouter } from "expo-router";
import { useEffect } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { live, useLive } from "../state/app-live.ts";
import type { Answer } from "../state/live.ts";
import { type Choices, priceText, sortModels } from "../state/new-chat.ts";
import { palette } from "../theme/tokens.ts";
import { Button } from "./Button.tsx";
import { ChoicePicker } from "./ChoicePicker.tsx";
import { typography } from "./colors.ts";
import { Icon } from "./Icon.tsx";
import { LevelPicker } from "./LevelPicker.tsx";
import { PressableScale } from "./PressableScale.tsx";
import { SectionHeader } from "./SectionHeader.tsx";
import { Skeleton } from "./Skeleton.tsx";
import { useScreenInsets } from "./use-screen-insets.ts";

export function ModelScreen({ id }: { id: string }) {
  const router = useRouter();
  const { phase, ...state } = useLive(({ phase, choices, switches, app }) => ({
    ...{ phase, choices, change: switches[id], session: app.sessions[id] },
  }));
  useEffect(() => {
    if (phase === "paired") void live.loadChoices();
  }, [phase]);
  return (
    <ModelView
      {...state}
      onClose={() => (router.canGoBack() ? router.back() : router.replace("/"))}
      onChange={(wanted) => void live.setModel(id, wanted)}
      onTryAgain={() => void live.loadChoices()}
    />
  );
}

export interface ModelViewProps {
  session?: Session;
  choices: Choices | null;
  /** While a change is on its way, or why it did not work. */
  change?: Answer;
  onClose: () => void;
  onChange: (wanted: SetModelRequest) => void;
  onTryAgain: () => void;
}

/** What this one chat uses. It shows a change only once the agent has made it. */
export function ModelView({ session, choices, change, ...on }: ModelViewProps) {
  const insets = useScreenInsets();
  const colors = palette("dark");
  const { models = [], state = "loading", problem } = choices ?? {};
  const levels = models.find(({ id }) => id === session?.model)?.levels ?? [];
  const isSending = change?.isSending === true;
  const failed = change?.problem ?? (state === "failed" ? problem : undefined);
  return (
    <View style={[styles.screen, { backgroundColor: colors["bg.canvas"], paddingTop: insets.top }]}>
      <View style={styles.header}>
        <PressableScale accessibilityLabel="Close" onPress={on.onClose} style={styles.close}>
          <Icon name="close" color={colors["text.primary"]} size={18} />
        </PressableScale>
        <Text
          accessibilityRole="header"
          style={[typography("bodyStrong"), styles.grow, { color: colors["text.primary"] }]}
        >
          Model and effort
        </Text>
        {isSending ? (
          <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
            Changing…
          </Text>
        ) : null}
      </View>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        {failed ? (
          <Text
            accessibilityRole="alert"
            style={[typography("caption"), { color: colors["danger.fg"] }]}
          >
            {failed}
          </Text>
        ) : null}
        {state === "loading" ? <Skeleton width="85%" /> : null}
        {state === "failed" ? <Button label="Try again" onPress={on.onTryAgain} /> : null}
        {state === "ready" ? (
          <>
            {levels.length > 1 ? (
              <>
                <SectionHeader label="Effort" />
                <LevelPicker
                  levels={levels}
                  selected={session?.thinking}
                  disabled={isSending}
                  onSelect={(thinking) => on.onChange({ thinking })}
                />
              </>
            ) : null}
            <SectionHeader label="Model" />
            <ChoicePicker
              what="model"
              choices={sortModels(models).map((each) => ({
                ...{ id: each.id, title: each.name },
                detail: `${each.provider} · ${priceText(each)}`,
              }))}
              selected={session?.model}
              onSelect={(model) => on.onChange({ model })}
            />
          </>
        ) : null}
      </ScrollView>
    </View>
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
    paddingLeft: 6,
    paddingRight: 20,
  },
  close: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  grow: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 8,
  },
});
