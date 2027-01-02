import type { AgentKind, TimelineItem } from "@cockpit/protocol";
import { memo } from "react";
import { Text } from "react-native";
import { palette } from "../theme/tokens.ts";
import { typography } from "./colors.ts";
import { MessageBubble } from "./MessageBubble.tsx";
import { Step } from "./Step.tsx";
import { ThinkingDisclosure } from "./ThinkingDisclosure.tsx";

function Problem({ text }: { text: string }) {
  const color = palette("dark")["danger.fg"];
  return (
    <Text selectable style={[typography("body"), { color }]}>
      {text}
    </Text>
  );
}

/** One thing that happened. Drawn again only when it changed, because a timeline can be long. */
export const TimelineEntry = memo(function TimelineEntry({
  agent,
  item,
}: {
  agent: AgentKind;
  item: TimelineItem;
}) {
  const { kind, text = "", status, notice } = item;
  switch (kind) {
    case "user_message":
      return <MessageBubble agent={agent} role="user" text={text} />;
    case "assistant_text":
      return (
        <MessageBubble
          agent={agent}
          role="assistant"
          text={text}
          streaming={status === "streaming"}
        />
      );
    case "thinking":
      return (
        <ThinkingDisclosure
          text={text}
          durationMs={item.durationMs}
          streaming={status === "streaming"}
        />
      );
    case "tool_call":
    case "diff":
      return <Step item={item} />;
    case "error":
      return <Problem text={text || notice?.text || "Something went wrong"} />;
    case "notice":
      if (notice?.severity === "error") return <Problem text={notice.text} />;
      return <MessageBubble agent={agent} role="system" text={notice?.text ?? text} />;
    case "turn_summary":
      return (
        <MessageBubble agent={agent} role="system" text={notice?.text || text || "Completed"} />
      );
    case "image":
      return (
        <MessageBubble agent={agent} role="system" text="A picture, which the app can't show yet" />
      );
    default:
      return null;
  }
});
