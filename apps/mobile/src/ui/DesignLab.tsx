import type { Session, TimelineItem } from "@cockpit/protocol";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { mockApproval } from "../state/mock.ts";
import { palette, type ThemeMode } from "../theme/tokens.ts";
import { AgentBadge } from "./AgentBadge.tsx";
import { AmbientBackground } from "./AmbientBackground.tsx";
import { CockpitMark } from "./CockpitMark.tsx";
import { CodeBlock } from "./CodeBlock.tsx";
import { typography } from "./colors.ts";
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
      <AmbientBackground mode={theme} />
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
                DESIGN LAB
              </Text>
              <Text
                numberOfLines={1}
                style={[typography("chip"), { color: colors["text.secondary"] }]}
              >
                TOKENS / PRIMITIVES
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
                  { backgroundColor: theme === m ? colors["primary.bg"] : "transparent" },
                ]}
              >
                <Text
                  style={[
                    typography("chip"),
                    { color: theme === m ? colors["primary.fg"] : colors["text.secondary"] },
                  ]}
                >
                  {m.toUpperCase()}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        <SectionHeader label="01 / COLOUR" right="FLAT · NO GRADIENT" mode={theme} />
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

        <SectionHeader label="02 / TYPE" right="SF PRO + MENLO" mode={theme} />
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

        <SectionHeader label="03 / MARKS" right="● PI / ■ CODEX / ◆ CLAUDE" mode={theme} />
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

        <SectionHeader label="04 / SIGNAL TICKET" right="ONE LOUD OBJECT" mode={theme} />
        <NeedsYouCard approval={mockApproval} session={SAMPLE_SESSION} mode={theme} />

        <SectionHeader label="05 / QUEUE ROW" mode={theme} />
        <SessionRow session={SAMPLE_SESSION} timeLabel="0:42" index="01" mode={theme} />
        <SessionRow
          session={{
            ...SAMPLE_SESSION,
            id: "s_idle",
            agent: "codex",
            status: "idle",
            title: "Fix flaky test in payments",
            lastLine: "Completed · 2m 14s",
          }}
          timeLabel="2H AGO"
          index="02"
          mode={theme}
        />

        <SectionHeader label="06 / LOG PANELS" mode={theme} />
        <ThinkingDisclosure
          text="Inspect schema, write migration, run bun test."
          durationMs={6000}
          mode={theme}
        />
        <ToolCard item={SAMPLE_TOOL} mode={theme} />
        <CodeBlock mode={theme} code={"bun run migrate\nbun test --bail"} />

        <SectionHeader label="07 / LOADING" mode={theme} />
        <SessionRowSkeleton mode={theme} />
      </ScrollView>
    </View>
  );
}

function Section({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
void Section;

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 16,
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
    borderWidth: 1,
  },
  segmentItem: {
    paddingHorizontal: 8,
    paddingVertical: 6,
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
