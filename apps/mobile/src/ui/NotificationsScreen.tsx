import { setStringAsync } from "expo-clipboard";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import { live, useLive } from "../state/app-live.ts";
import type { Notifications } from "../state/live.ts";
import { palette, tokens } from "../theme/tokens.ts";
import { Button } from "./Button.tsx";
import { typography } from "./colors.ts";
import { Icon } from "./Icon.tsx";
import { PressableScale } from "./PressableScale.tsx";
import { Skeleton } from "./Skeleton.tsx";
import { useScreenInsets } from "./use-screen-insets.ts";

const NTFY_APP = "https://apps.apple.com/app/ntfy/id1625396347";

const colors = palette("dark");

export function NotificationsScreen() {
  const router = useRouter();
  const { phase, notifications } = useLive(({ phase, notifications }) => ({
    phase,
    notifications,
  }));
  useEffect(() => {
    if (phase === "paired") void live.loadNotifications();
  }, [phase]);
  return (
    <NotificationsView
      notifications={notifications}
      onClose={() => (router.canGoBack() ? router.back() : router.replace("/"))}
      onCopy={(topic) => void setStringAsync(topic)}
      onGetApp={() => void Linking.openURL(NTFY_APP)}
      onSwitch={(isOn) => void live.setNotifications(isOn)}
      onTest={() => void live.testNotifications()}
      onTryAgain={() => void live.loadNotifications()}
    />
  );
}

export interface NotificationsViewProps {
  notifications: Notifications | null;
  onClose: () => void;
  onCopy: (topic: string) => void;
  onGetApp: () => void;
  onSwitch: (isOn: boolean) => void;
  onTest: () => void;
  onTryAgain: () => void;
}

/** Turns messages to this phone on and off, and helps to set up the app that shows them. */
export function NotificationsView({
  notifications,
  onClose,
  onCopy,
  onGetApp,
  onSwitch,
  onTest,
  onTryAgain,
}: NotificationsViewProps) {
  const insets = useScreenInsets();
  const [hasCopied, setHasCopied] = useState(false);
  const { state = "loading", settings, isBusy = false, problem, wasSent } = notifications ?? {};
  const body = [typography("body"), { color: colors["text.primary"] }];
  const quiet = [typography("caption"), { color: colors["text.secondary"] }];
  return (
    <View style={[styles.screen, { backgroundColor: colors["bg.canvas"], paddingTop: insets.top }]}>
      <View style={styles.header}>
        <PressableScale accessibilityLabel="Close" onPress={onClose} style={styles.close}>
          <Icon name="close" color={colors["text.primary"]} size={18} />
        </PressableScale>
        <Text
          accessibilityRole="header"
          style={[typography("bodyStrong"), { color: colors["text.primary"] }]}
        >
          Notifications
        </Text>
      </View>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
        <Text style={body}>
          Know when an agent needs you or is done, also while Cockpit is closed.
        </Text>
        {problem ? (
          <Text
            accessibilityRole="alert"
            style={[typography("caption"), { color: colors["danger.fg"] }]}
          >
            {problem}
          </Text>
        ) : null}
        {state === "loading" ? <Skeleton height={72} radius={tokens.radius.card} /> : null}
        {state === "failed" ? <Button label="Try again" onPress={onTryAgain} /> : null}
        {settings ? (
          <>
            <Button
              kind={settings.isOn ? "quiet" : "signal"}
              label={settings.isOn ? "Turn off notifications" : "Turn on notifications"}
              disabled={isBusy}
              onPress={() => onSwitch(!settings.isOn)}
            />
            {settings.isOn ? (
              <>
                <View style={styles.step}>
                  <Text style={body}>
                    1. Install the free ntfy app and allow its notifications.
                  </Text>
                  <Button label="Get ntfy" onPress={onGetApp} />
                </View>
                <View style={styles.step}>
                  <Text style={body}>2. In ntfy, tap + and paste your topic.</Text>
                  <Text selectable style={[typography("code"), { color: colors["text.primary"] }]}>
                    {settings.topic}
                  </Text>
                  <Button
                    label={hasCopied ? "Copied" : "Copy topic"}
                    onPress={() => {
                      onCopy(settings.topic);
                      setHasCopied(true);
                    }}
                  />
                </View>
                <View style={styles.step}>
                  <Text style={body}>3. See if it arrives.</Text>
                  <Button label="Send a test" disabled={isBusy} onPress={onTest} />
                  {wasSent ? (
                    <Text accessibilityRole="alert" style={quiet}>
                      Sent. It should be here in a few seconds.
                    </Text>
                  ) : null}
                </View>
              </>
            ) : null}
            <Text style={quiet}>
              {`Messages go through ${settings.server.replace(/^https?:\/\//, "")}. They name the agent and say what it needs, never a command, file or project. Keep the topic to yourself: whoever has it can read them.`}
            </Text>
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
    paddingTop: 8,
    gap: 20,
  },
  step: {
    gap: 10,
  },
});
