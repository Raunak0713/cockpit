import type { Session } from "@cockpit/protocol";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { palette, tokens, type ThemeMode } from "../theme/tokens.ts";
import { AgentBadge } from "./AgentBadge.tsx";
import { AmbientBackground } from "./AmbientBackground.tsx";
import { Card } from "./Card.tsx";
import { CodeBlock } from "./CodeBlock.tsx";
import { typography, withAlpha } from "./colors.ts";
import { SessionRow } from "./SessionRow.tsx";
import { SessionRowSkeleton, Skeleton } from "./Skeleton.tsx";
import { StatusChip } from "./StatusChip.tsx";

const sampleSessions: Array<{ session: Session; time: string }> = [
  {
    time: "now",
    session: {
      id: "s_running",
      agent: "claude",
      nativeId: "n1",
      title: "Refactoring the auth middleware",
      repo: { id: "r_crypt", name: "crypt", path: "~/Documents/Code/crypt", branch: "main" },
      cwd: "~/Documents/Code/crypt",
      status: "running",
      unread: false,
      createdAt: 1,
      updatedAt: 2,
      lastLine: "Editing src/auth.ts…",
    },
  },
  {
    time: "0:42",
    session: {
      id: "s_needs",
      agent: "pi",
      nativeId: "n2",
      title: "Run migrations?",
      repo: { id: "r_crypt", name: "crypt", path: "~/Documents/Code/crypt" },
      cwd: "~/Documents/Code/crypt",
      status: "needs_you",
      unread: true,
      createdAt: 1,
      updatedAt: 2,
      pendingApprovalId: "a_1",
      lastLine: "Waiting for approval",
    },
  },
  {
    time: "2h",
    session: {
      id: "s_idle",
      agent: "codex",
      nativeId: "n3",
      title: "Fix flaky test in payments",
      repo: { id: "r_pay", name: "payments", path: "~/Documents/Code/payments" },
      cwd: "~/Documents/Code/payments",
      status: "idle",
      unread: false,
      createdAt: 1,
      updatedAt: 2,
      costUsd: 0.14,
      lastLine: "Completed · 2m 14s",
    },
  },
  {
    time: "1d",
    session: {
      id: "s_err",
      agent: "pi",
      nativeId: "n4",
      title: "Add pagination to transcript",
      repo: { id: "r_crypt", name: "crypt", path: "~/Documents/Code/crypt" },
      cwd: "~/Documents/Code/crypt",
      status: "error",
      unread: false,
      createdAt: 1,
      updatedAt: 2,
      error: "pi exited (code 1)",
    },
  },
];

function Section({
  title,
  subtitle,
  theme,
  children,
}: {
  title: string;
  subtitle?: string;
  theme: ThemeMode;
  children: React.ReactNode;
}) {
  const colors = palette(theme);
  return (
    <View style={styles.section}>
      <Text style={[typography("title2"), { color: colors["text.primary"] }]}>{title}</Text>
      {subtitle ? (
        <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>{subtitle}</Text>
      ) : null}
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

export function DesignLab() {
  const [theme, setTheme] = useState<ThemeMode>("dark");
  const colors = palette(theme);
  const swatches: Array<keyof typeof colors> = [
    "bg.canvas",
    "bg.surface",
    "bg.surface2",
    "bg.surface3",
    "accent.pi",
    "accent.codex",
    "accent.claude",
    "status.running",
    "status.needsYou",
    "status.done",
    "status.error",
    "text.primary",
  ];
  const typeRoles = [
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
      >
      <View
        style={[
          styles.header,
          { backgroundColor: colors["bg.canvas"], borderBottomColor: colors["border.hairline"] },
        ]}
      >
        <View style={styles.headerText}>
          <Text style={[typography("largeTitle"), { color: colors["text.primary"] }]}>
            Design Lab
          </Text>
          <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
            Tokens · primitives · states
          </Text>
        </View>
        <View style={[styles.segment, { backgroundColor: colors["bg.surface2"] }]}>
          {(["dark", "light"] as const).map((m) => (
            <Pressable
              key={m}
              accessibilityRole="button"
              accessibilityLabel={`Switch to ${m} theme`}
              onPress={() => setTheme(m)}
              style={[
                styles.segmentItem,
                theme === m ? { backgroundColor: colors["primary.bg"] } : null,
              ]}
            >
              <Text
                style={[
                  typography("chip"),
                  { color: theme === m ? colors["primary.fg"] : colors["text.secondary"] },
                ]}
              >
                {m === "dark" ? "Dark" : "Light"}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <Section title="Colour" subtitle="One accent per agent, one semantic status colour" theme={theme}>
        <View style={styles.grid}>
          {swatches.map((key) => (
            <View key={key} style={styles.swatchCell}>
              <View
                style={[
                  styles.swatch,
                  { backgroundColor: colors[key], borderColor: colors["border.strong"] },
                ]}
              />
              <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
                {key}
              </Text>
            </View>
          ))}
        </View>
      </Section>

      <Section title="Typography" subtitle="SF Pro for UI · monospace only for code" theme={theme}>
        {typeRoles.map((role) => (
          <View key={role} style={styles.typeRow}>
            <Text style={[typography("caption"), { color: colors["text.tertiary"] }]}>{role}</Text>
            <Text style={[typography(role), { color: colors["text.primary"] }]}>
              {role === "code" ? "bun test --bail" : "Cockpit keeps you in control"}
            </Text>
          </View>
        ))}
      </Section>

      <Section title="Spacing & radii" subtitle="4/8pt rhythm · squircle-ish corners" theme={theme}>
        <View style={styles.spaceRow}>
          {tokens.space.map((s) => (
            <View key={s} style={styles.spaceCell}>
              <View
                style={{
                  width: Math.max(2, s),
                  height: 18,
                  borderRadius: 2,
                  backgroundColor: colors["accent.codex"],
                  opacity: 0.8,
                }}
              />
              <Text style={[typography("chip"), { color: colors["text.tertiary"] }]}>{s}</Text>
            </View>
          ))}
        </View>
        <View style={styles.radiusRow}>
          {Object.entries(tokens.radius).map(([name, value]) => (
            <View key={name} style={styles.radiusCell}>
              <View
                style={{
                  width: 54,
                  height: 42,
                  borderRadius: value,
                  backgroundColor: colors["bg.surface2"],
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: colors["border.strong"],
                }}
              />
              <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
                {name} · {value}
              </Text>
            </View>
          ))}
        </View>
      </Section>

      <Section title="Agent badges" subtitle="π pi · C Codex · ✦ Claude" theme={theme}>
        <View style={styles.row}>
          {(["pi", "codex", "claude"] as const).map((agent) => (
            <View key={agent} style={styles.badgeSample}>
              <AgentBadge agent={agent} size={40} live mode={theme} />
              <AgentBadge agent={agent} size={28} mode={theme} />
              <AgentBadge agent={agent} size={20} mode={theme} />
            </View>
          ))}
        </View>
      </Section>

      <Section title="Status chips" subtitle="Needs you shares its amber with approval borders" theme={theme}>
        <View style={styles.wrapRow}>
          {statuses.map((status) => (
            <StatusChip key={status} status={status} mode={theme} />
          ))}
        </View>
      </Section>

      <Section title="Session rows" subtitle="Inbox primitives with live agent badge" theme={theme}>
        {sampleSessions.map(({ session, time }) => (
          <SessionRow key={session.id} session={session} timeLabel={time} mode={theme} />
        ))}
      </Section>

      <Section title="Cards & accents" subtitle="Hairline borders · 20pt radius · no heavy shadows" theme={theme}>
        <Card mode={theme} accentColor={colors["accent.pi"]}>
          <Text style={[typography("bodyStrong"), { color: colors["text.primary"] }]}>
            Needs you
          </Text>
          <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
            pi wants to approve a command
          </Text>
        </Card>
        <Card mode={theme}>
          <Text style={[typography("body"), { color: colors["text.primary"] }]}>
            Plain surface card with hairline border.
          </Text>
        </Card>
      </Section>

      <Section title="Code block" subtitle="Monospace 13/19 · collapsible after 12 lines" theme={theme}>
        <CodeBlock
          mode={theme}
          code={"rm -rf dist && bun run migrate\nbun test --bail"}
        />
      </Section>

      <Section title="Loading states" subtitle="Skeletons, never a full-screen spinner" theme={theme}>
        <SessionRowSkeleton mode={theme} />
        <View style={styles.skeletonRow}>
          <Skeleton width={120} height={12} mode={theme} />
          <Skeleton width={64} height={12} mode={theme} />
          <Skeleton width={48} height={12} mode={theme} />
        </View>
      </Section>

      <Section title="Buttons" subtitle="52pt primary · 44pt secondary · thumb-first" theme={theme}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Allow once"
          style={[styles.primaryButton, { backgroundColor: colors["primary.bg"] }]}
        >
          <Text style={[typography("button"), { color: colors["primary.fg"] }]}>Allow once</Text>
        </Pressable>
        <View style={styles.buttonRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Always in repo"
            style={[styles.secondaryButton, { backgroundColor: colors["secondary.bg"] }]}
          >
            <Text style={[typography("button"), { color: colors["secondary.fg"] }]}>
              Always in repo
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Deny"
            style={[
              styles.secondaryButton,
              {
                backgroundColor: withAlpha(colors["danger.fg"], 0.12),
                borderColor: colors["danger.border"],
              },
            ]}
          >
            <Text style={[typography("button"), { color: colors["danger.fg"] }]}>Deny</Text>
          </Pressable>
        </View>
      </Section>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    paddingBottom: 64,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 64,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerText: {
    gap: 2,
  },
  segment: {
    flexDirection: "row",
    borderRadius: 999,
    padding: 3,
    gap: 2,
  },
  segmentItem: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  section: {
    paddingHorizontal: 16,
    paddingTop: 24,
    gap: 4,
  },
  sectionBody: {
    gap: 12,
    marginTop: 8,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  swatchCell: {
    width: "31%",
    gap: 4,
  },
  swatch: {
    height: 44,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  typeRow: {
    gap: 2,
  },
  spaceRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    flexWrap: "wrap",
    gap: 10,
  },
  spaceCell: {
    alignItems: "center",
    gap: 4,
  },
  radiusRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  radiusCell: {
    alignItems: "center",
    gap: 4,
  },
  row: {
    flexDirection: "row",
    gap: 16,
    alignItems: "center",
  },
  badgeSample: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  wrapRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  skeletonRow: {
    flexDirection: "row",
    gap: 10,
  },
  primaryButton: {
    height: 52,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonRow: {
    flexDirection: "row",
    gap: 12,
  },
  secondaryButton: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "transparent",
  },
});
