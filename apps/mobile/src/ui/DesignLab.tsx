import type { Session, TimelineItem } from "@cockpit/protocol";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { mockApproval, mockRiskyApproval } from "../state/mock.ts";
import { palette, type ThemeMode, tokens } from "../theme/tokens.ts";
import { AgentBadge } from "./AgentBadge.tsx";
import { Button } from "./Button.tsx";
import { CockpitMark } from "./CockpitMark.tsx";
import { CodeBlock } from "./CodeBlock.tsx";
import { Composer } from "./Composer.tsx";
import { typography } from "./colors.ts";
import { LevelPicker } from "./LevelPicker.tsx";
import { NeedsYouCard } from "./NeedsYouCard.tsx";
import { SectionHeader } from "./SectionHeader.tsx";
import { SessionRow } from "./SessionRow.tsx";
import { SessionRowSkeleton } from "./Skeleton.tsx";
import { StatusChip } from "./StatusChip.tsx";
import { ThinkingDisclosure } from "./ThinkingDisclosure.tsx";
import { ToolCard } from "./ToolCard.tsx";

const SAMPLE_SESSION: Session = {
  id: "s_demo",
  agent: "claude",
  nativeId: "demo",
  title: "Refactoring the auth middleware",
  repo: { id: "r_crypt", name: "crypt", path: "~/Documents/Code/crypt", branch: "main" },
  cwd: "~/Documents/Code/crypt",
  status: "running",
  unread: false,
  createdAt: 1,
  updatedAt: 2,
  lastLine: "Editing src/auth.ts…",
};

const SAMPLE_TOOL: TimelineItem = {
  id: "i_tool",
  sessionId: "s_demo",
  seq: 1,
  kind: "tool_call",
  createdAt: 1,
  status: "done",
  durationMs: 42,
  tool: {
    callId: "c1",
    name: "edit",
    title: "Edited 2 files",
    subtitle: "src/db/schema.ts · src/db/migrate.ts",
    resultPreview: "2 files changed",
  },
  diff: {
    files: [
      { path: "src/db/schema.ts", additions: 28, deletions: 4 },
      { path: "src/db/migrate.ts", additions: 14, deletions: 0 },
    ],
    additions: 42,
    deletions: 4,
  },
};

export function DesignLab() {
  const [theme, setTheme] = useState<ThemeMode>("dark");
  const colors = palette(theme);
  const swatches: Array<keyof typeof colors> = [
    "bg.canvas",
    "bg.surface",
    "bg.surface2",
    "bg.surface3",
    "border.strong",
    "text.primary",
    "accent.pi",
    "accent.codex",
    "accent.claude",
    "status.needsYou",
    "status.error",
    "primary.bg",
  ];
  const roles = [
    "largeTitle",
    "title2",
    "body",
    "bodyStrong",
    "caption",
    "chip",
    "button",
    "code",
  ] as const;
  const statuses = ["connecting", "idle", "running", "needs_you", "error", "closed"] as const;

  return (
    <View style={[styles.root, { backgroundColor: colors["bg.canvas"] }]}>
      <ScrollView
        style={{ backgroundColor: "transparent" }}
        contentContainerStyle={styles.content}
        stickyHeaderIndices={[0]}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={[
            styles.header,
            { backgroundColor: colors["bg.canvas"], borderBottomColor: colors["border.hairline"] },
          ]}
        >
          <View style={styles.headerLeft}>
            <CockpitMark size={30} mode={theme} />
            <View>
              <Text style={[typography("title2"), { color: colors["text.primary"] }]}>
                Design Lab
              </Text>
              <Text
                numberOfLines={1}
                style={[typography("caption"), { color: colors["text.secondary"] }]}
              >
                Colours, type and parts
              </Text>
            </View>
          </View>
          <View style={[styles.segment, { borderColor: colors["border.strong"] }]}>
            {(["dark", "light"] as const).map((m) => (
              <Pressable
                key={m}
                accessibilityRole="button"
                accessibilityLabel={`Switch to ${m} theme`}
                onPress={() => setTheme(m)}
                style={[
                  styles.segmentItem,
                  { backgroundColor: theme === m ? colors["text.primary"] : "transparent" },
                ]}
              >
                <Text
                  style={[
                    typography("caption"),
                    { color: theme === m ? colors["bg.canvas"] : colors["text.secondary"] },
                  ]}
                >
                  {m === "dark" ? "Dark" : "Light"}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        <SectionHeader label="Colour" right="Lime means your turn" mode={theme} />
        <View style={styles.grid}>
          {swatches.map((key) => (
            <View key={key} style={styles.swatchCell}>
              <View
                style={[
                  styles.swatch,
                  { backgroundColor: colors[key], borderColor: colors["border.hairline"] },
                ]}
              />
              <Text
                numberOfLines={1}
                style={[typography("chip"), styles.swatchLabel, { color: colors["text.primary"] }]}
              >
                {key}
              </Text>
              <Text
                numberOfLines={1}
                style={[typography("chip"), styles.swatchLabel, { color: colors["text.tertiary"] }]}
              >
                {colors[key]}
              </Text>
            </View>
          ))}
        </View>

        <SectionHeader label="Type" right="Mono is for machines" mode={theme} />
        {roles.map((role) => (
          <View
            key={role}
            style={[styles.typeRow, { borderBottomColor: colors["border.hairline"] }]}
          >
            <Text
              style={[typography("chip"), styles.typeLabel, { color: colors["text.tertiary"] }]}
            >
              {role}
            </Text>
            <Text
              style={[
                typography(role),
                { color: colors["text.primary"], flex: 1 },
                role === "largeTitle" ? styles.display : null,
              ]}
              numberOfLines={role === "largeTitle" || role === "title2" ? 2 : 1}
            >
              {role === "code" ? "$ bun test --bail" : "Cockpit keeps you in control"}
            </Text>
          </View>
        ))}

        <SectionHeader label="Agents and status" mode={theme} />
        <View style={styles.marksRow}>
          {(["pi", "codex", "claude"] as const).map((agent) => (
            <View key={agent} style={styles.markSample}>
              <AgentBadge agent={agent} size={40} live mode={theme} />
              <AgentBadge agent={agent} size={28} mode={theme} />
              <AgentBadge agent={agent} size={20} mode={theme} />
            </View>
          ))}
        </View>
        <View style={styles.wrapRow}>
          {statuses.map((status) => (
            <StatusChip key={status} status={status} mode={theme} />
          ))}
        </View>

        <SectionHeader label="Requests" right="High risk needs a review" mode={theme} />
        <NeedsYouCard approval={mockApproval} session={SAMPLE_SESSION} mode={theme} />
        <NeedsYouCard approval={mockRiskyApproval} mode={theme} />

        <SectionHeader label="Buttons" mode={theme} />
        <Button kind="signal" label="Answers a request" mode={theme} />
        <Button kind="solid" label="Main action" mode={theme} />
        <Button kind="quiet" label="Other action" mode={theme} />
        <Button kind="danger" label="Says no" mode={theme} />
        <Button label="Not ready" disabled mode={theme} />

        <SectionHeader label="Sessions" mode={theme} />
        <SessionRow session={SAMPLE_SESSION} timeLabel="0:42" mode={theme} />
        <SessionRow
          session={{
            ...SAMPLE_SESSION,
            id: "s_idle",
            agent: "codex",
            status: "idle",
            title: "Fix flaky test in payments",
            lastLine: "Completed · 2m 14s",
          }}
          timeLabel="2h"
          mode={theme}
        />

        <SectionHeader label="Timeline" mode={theme} />
        <ThinkingDisclosure
          text="Inspect schema, write migration, run bun test."
          durationMs={6000}
          mode={theme}
        />
        <ToolCard item={SAMPLE_TOOL} mode={theme} />
        <CodeBlock mode={theme} code={"bun run migrate\nbun test --bail"} />

        <SectionHeader label="Message box" mode={theme} />
        <Composer
          agent="pi"
          model="DeepSeek V4.1 Flash (Free)"
          effort="High"
          compact
          mode={theme}
        />
        <Composer agent="pi" model="Opus 5" effort="Max" running mode={theme} />
        <Composer
          agent="pi"
          model="Opus 5"
          effort="Max"
          draft="And now the tests, but only the ones for the new folder"
          running
          mode={theme}
        />

        <SectionHeader label="Effort" mode={theme} />
        <LevelPicker
          levels={["off", "minimal", "low", "medium", "high", "xhigh", "max"]}
          selected="high"
          onSelect={() => undefined}
        />

        <SectionHeader label="Loading" mode={theme} />
        <SessionRowSkeleton mode={theme} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 16,
    gap: 8,
    paddingBottom: 64,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 58,
    paddingBottom: 12,
    borderBottomWidth: 1,
    gap: 10,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
  },
  segment: {
    flexDirection: "row",
    borderRadius: tokens.radius.pill,
    borderWidth: 1,
    overflow: "hidden",
  },
  segmentItem: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  swatchCell: {
    width: "30%",
    gap: 4,
  },
  swatch: {
    height: 40,
    borderRadius: tokens.radius.cardSmall,
    borderWidth: 1,
  },
  swatchLabel: {
    fontSize: 9.5,
    letterSpacing: 0,
  },
  typeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 9,
    borderBottomWidth: 1,
  },
  typeLabel: {
    width: 76,
  },
  display: {
    fontSize: 30,
    lineHeight: 32,
  },
  marksRow: {
    flexDirection: "row",
    gap: 16,
    alignItems: "center",
  },
  markSample: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  wrapRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 12,
  },
});
