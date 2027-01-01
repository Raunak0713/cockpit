import type { AgentKind } from "@cockpit/protocol";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { palette, tokens } from "../theme/tokens.ts";
import { AgentBadge } from "./AgentBadge.tsx";
import { Card } from "./Card.tsx";
import { typography } from "./colors.ts";

const AGENTS: AgentKind[] = ["pi", "codex", "claude"];

export function NewSessionScreen() {
  const router = useRouter();
  const colors = palette("dark");
  const [agent, setAgent] = useState<AgentKind>("pi");
  return (
    <View style={[styles.screen, { backgroundColor: colors["bg.canvas"] }]}>
      <View style={styles.header}>
        <Text style={[typography("title2"), { color: colors["text.primary"] }]}>New session</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Cancel" onPress={() => router.back()}>
          <Text style={[typography("body"), { color: colors["text.secondary"] }]}>Cancel</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.label, typography("caption"), { color: colors["text.tertiary"] }]}>
          AGENT
        </Text>
        <View style={styles.tiles}>
          {AGENTS.map((a) => {
            const selected = a === agent;
            return (
              <Pressable
                key={a}
                accessibilityRole="button"
                accessibilityLabel={`Choose ${a}`}
                onPress={() => setAgent(a)}
                style={[
                  styles.tile,
                  {
                    backgroundColor: colors["bg.surface"],
                    borderColor: selected ? colors["accent.pi"] : colors["border.hairline"],
                    borderWidth: selected ? 2 : StyleSheet.hairlineWidth,
                  },
                ]}
              >
                <AgentBadge agent={a} size={28} />
                <Text style={[typography("caption"), { color: colors["text.primary"] }]}>{a}</Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={[styles.label, typography("caption"), { color: colors["text.tertiary"] }]}>
          REPO
        </Text>
        <Card style={styles.rowCard}>
          <View style={styles.row}>
            <View>
              <Text style={[typography("bodyStrong"), { color: colors["text.primary"] }]}>
                crypt
              </Text>
              <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
                main · 2 sessions
              </Text>
            </View>
            <Text style={[typography("title2"), { color: colors["text.tertiary"] }]}>›</Text>
          </View>
        </Card>

        <Text style={[styles.label, typography("caption"), { color: colors["text.tertiary"] }]}>
          MODEL &amp; THINKING
        </Text>
        <Card style={styles.rowCard}>
          <View style={styles.row}>
            <Text style={[typography("body"), { color: colors["text.primary"] }]}>
              Claude Fable 5 · high
            </Text>
            <Text style={[typography("title2"), { color: colors["text.tertiary"] }]}>›</Text>
          </View>
        </Card>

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

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Start session"
          onPress={() => router.back()}
          style={[styles.start, { backgroundColor: colors["primary.bg"] }]}
        >
          <Text style={[typography("button"), { color: colors["primary.fg"] }]}>Start →</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    paddingTop: 64,
  },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  content: {
    paddingHorizontal: 16,
    paddingBottom: 40,
    gap: 10,
  },
  label: {
    letterSpacing: 0.8,
    marginTop: 12,
  },
  tiles: {
    flexDirection: "row",
    gap: 10,
  },
  tile: {
    flex: 1,
    alignItems: "center",
    gap: 6,
    paddingVertical: 14,
    borderRadius: tokens.radius.cardSmall,
  },
  rowCard: {
    paddingVertical: 14,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  prompt: {
    minHeight: 110,
    borderRadius: tokens.radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    fontSize: 16,
    textAlignVertical: "top",
  },
  start: {
    height: 52,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
  },
});
