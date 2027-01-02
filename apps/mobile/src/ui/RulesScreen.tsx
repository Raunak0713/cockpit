import type { Rule } from "@cockpit/protocol";
import { useRouter } from "expo-router";
import { useEffect } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { live, useLive } from "../state/app-live.ts";
import type { Rules } from "../state/live.ts";
import { palette, tokens } from "../theme/tokens.ts";
import { reveal } from "../util/diff.ts";
import { Button } from "./Button.tsx";
import { agentMeta, typography } from "./colors.ts";
import { Icon } from "./Icon.tsx";
import { PressableScale } from "./PressableScale.tsx";
import { Skeleton } from "./Skeleton.tsx";
import { useScreenInsets } from "./use-screen-insets.ts";

export function RulesScreen() {
  const router = useRouter();
  const { phase, rules } = useLive(({ phase, rules }) => ({ phase, rules }));
  useEffect(() => {
    if (phase === "paired") void live.loadRules();
  }, [phase]);
  return (
    <RulesView
      rules={rules}
      onClose={() => (router.canGoBack() ? router.back() : router.replace("/"))}
      onRemove={({ id }) => void live.removeRule(id)}
      onTryAgain={() => void live.loadRules()}
    />
  );
}

export interface RulesViewProps {
  rules: Rules | null;
  onClose: () => void;
  onRemove: (rule: Rule) => void;
  onTryAgain: () => void;
}

/** What runs without asking, because somebody tapped "Always allow". */
export function RulesView({ rules, onClose, onRemove, onTryAgain }: RulesViewProps) {
  const insets = useScreenInsets();
  const colors = palette("dark");
  const { state = "loading", list = [], problem } = rules ?? {};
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
          Always allowed
        </Text>
      </View>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
        <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
          These exact commands run without asking in their project. Remove one to be asked again.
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
        {state === "ready" && list.length === 0 ? (
          <Text style={[typography("body"), { color: colors["text.secondary"] }]}>
            Nothing yet. Tap "Always allow" on a request to add its command here.
          </Text>
        ) : null}
        {list.map((rule) => (
          <View key={rule.id} style={[styles.card, { backgroundColor: colors["bg.surface"] }]}>
            <Text selectable style={[typography("code"), { color: colors["text.primary"] }]}>
              {reveal(rule.command)}
            </Text>
            <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
              {`${agentMeta(rule.agent).label} in ${rule.cwd}`}
            </Text>
            <Button
              kind="danger"
              label="Remove"
              accessibilityLabel={`Remove ${rule.command}`}
              onPress={() => onRemove(rule)}
            />
          </View>
        ))}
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
    gap: 16,
  },
  card: {
    borderRadius: tokens.radius.card,
    padding: 16,
    gap: 10,
  },
});
