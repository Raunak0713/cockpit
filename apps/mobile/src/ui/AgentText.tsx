import type { AgentKind } from "@cockpit/protocol";
import type { ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { palette, tokens } from "../theme/tokens.ts";
import { type Block, readMarkdown, type Span } from "../util/markdown.ts";
import { agentMeta, typography } from "./colors.ts";

export interface AgentTextProps {
  agent: AgentKind;
  text: string;
  streaming?: boolean;
  mode?: "dark" | "light";
}

/** What an agent wrote: paragraphs, lists and code, each drawn as what it is. */
export function AgentText({ agent, text, streaming = false, mode = "dark" }: AgentTextProps) {
  const colors = palette(mode);
  const blocks = readMarkdown(text);
  const cursor = streaming ? <Text style={{ color: colors["text.tertiary"] }}> ▍</Text> : null;
  const last = blocks.at(-1);
  return (
    <View style={styles.blocks}>
      {blocks.map((block) => (
        <BlockView key={block.at} {...{ block, agent, mode }}>
          {block === last ? cursor : null}
        </BlockView>
      ))}
      {last ? null : cursor}
    </View>
  );
}

interface BlockViewProps {
  block: Block;
  agent: AgentKind;
  mode: "dark" | "light";
  children: ReactNode;
}

function BlockView({ block, agent, mode, children }: BlockViewProps) {
  const colors = palette(mode);
  const ink = { color: colors["text.primary"] };
  if (block.kind === "code") {
    const code = (
      <Text selectable style={[typography("code"), ink]}>
        {block.text}
        {children}
      </Text>
    );
    const box = [styles.code, { backgroundColor: colors["bg.surface"] }];
    // Code keeps its lines and scrolls sideways. Plain text wraps, so that all of it can be read.
    if (!block.language) return <View style={[box, styles.codeInside]}>{code}</View>;
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={box}
        contentContainerStyle={styles.codeInside}
      >
        {code}
      </ScrollView>
    );
  }
  const accent = { color: colors[agentMeta(agent).accentKey] };
  const spans = block.spans.map((span) => (
    <Text key={span.at} style={spanStyle(span.look, accent)}>
      {span.text}
    </Text>
  ));
  if (block.kind === "item") {
    return (
      <View style={[styles.item, { paddingLeft: block.depth * 18 }]}>
        <Text style={[typography("body"), styles.mark, { color: colors["text.tertiary"] }]}>
          {block.mark}
        </Text>
        <Text selectable style={[typography("body"), styles.grow, ink]}>
          {spans}
          {children}
        </Text>
      </View>
    );
  }
  const isHeading = block.kind === "heading";
  return (
    <Text
      selectable
      accessibilityRole={isHeading ? "header" : undefined}
      style={[typography(isHeading ? "heading" : "body"), ink, isHeading ? styles.heading : null]}
    >
      {spans}
      {children}
    </Text>
  );
}

/** Code wears the agent's colour instead of a box, because a box around part of a line has hard edges. */
function spanStyle(look: Span["look"], accent: { color: string }) {
  if (look === "code") return [typography("code"), styles.inLine, accent];
  if (look === "strong") return styles.strong;
  return look === "soft" ? styles.soft : undefined;
}

const styles = StyleSheet.create({
  blocks: {
    gap: 10,
  },
  heading: {
    marginTop: 6,
  },
  item: {
    flexDirection: "row",
    gap: 8,
  },
  mark: {
    minWidth: 14,
  },
  grow: {
    flex: 1,
  },
  code: {
    borderRadius: tokens.radius.card,
    flexGrow: 0,
  },
  codeInside: {
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  inLine: {
    fontSize: 14.5,
    lineHeight: 24,
  },
  strong: {
    fontWeight: "600",
  },
  soft: {
    fontStyle: "italic",
  },
});
