import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { palette } from "../theme/tokens.ts";
import { typography } from "./colors.ts";
import { formatDuration } from "./copy.ts";
import { StepLine } from "./StepLine.tsx";

export interface ThinkingDisclosureProps {
  text?: string;
  durationMs?: number;
  /** While it is still going on. */
  streaming?: boolean;
  mode?: "dark" | "light";
}

export function ThinkingDisclosure(props: ThinkingDisclosureProps) {
  const { text, durationMs, streaming = false, mode = "dark" } = props;
  const [isOpen, setIsOpen] = useState(false);
  const colors = palette(mode);
  const time = durationMs === undefined ? "" : ` for ${formatDuration(durationMs)}`;
  return (
    <View>
      <StepLine
        label={streaming ? "Thinking" : `Thought${time}`}
        state={streaming ? "busy" : "done"}
        isOpen={isOpen}
        onPress={text ? () => setIsOpen((before) => !before) : undefined}
        mode={mode}
      />
      {isOpen && text ? (
        <Text
          selectable
          style={[typography("step"), styles.text, { color: colors["text.secondary"] }]}
        >
          {text}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  text: {
    paddingLeft: 24,
    paddingBottom: 8,
  },
});
