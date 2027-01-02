import type { AgentKind } from "@cockpit/protocol";
import { StyleSheet, Text, View } from "react-native";
import type { OutMessage } from "../state/outbox.ts";
import { palette } from "../theme/tokens.ts";
import { Button } from "./Button.tsx";
import { typography } from "./colors.ts";
import { outboxText } from "./copy.ts";
import { MessageBubble } from "./MessageBubble.tsx";

export interface OutboxEntryProps {
  agent: AgentKind;
  message: OutMessage;
  onSendAgain: (clientMsgId: string) => void;
  onDiscard: (clientMsgId: string) => void;
}

/** A message that the agent hasn't started on, and how it is doing. */
export function OutboxEntry({ agent, message, onSendAgain, onDiscard }: OutboxEntryProps) {
  const colors = palette("dark");
  const { clientMsgId, state, text } = message;
  const needsPerson = state === "failed" || state === "unsure";
  const color = needsPerson ? colors["danger.fg"] : colors["text.tertiary"];
  return (
    <View style={styles.entry}>
      <MessageBubble agent={agent} role="user" text={text} />
      <Text
        accessibilityRole={needsPerson ? "alert" : undefined}
        style={[typography("caption"), styles.state, { color }]}
      >
        {outboxText(message)}
      </Text>
      {needsPerson || state === "waiting" ? (
        <View style={styles.actions}>
          <Button label="Remove" onPress={() => onDiscard(clientMsgId)} />
          {needsPerson ? (
            <Button kind="solid" label="Send again" onPress={() => onSendAgain(clientMsgId)} />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  entry: {
    gap: 6,
  },
  state: {
    textAlign: "right",
  },
  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 8,
  },
});
