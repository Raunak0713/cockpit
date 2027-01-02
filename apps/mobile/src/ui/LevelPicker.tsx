import { Pressable, StyleSheet, Text, View } from "react-native";
import { palette, tokens } from "../theme/tokens.ts";
import { typography } from "./colors.ts";
import { levelName } from "./copy.ts";

export interface LevelPickerProps {
  /** As the agent names them. There can be seven. */
  levels: string[];
  selected?: string;
  disabled?: boolean;
  onSelect: (level: string) => void;
}

/** How much the model thinks before it answers. */
export function LevelPicker({ levels, selected, disabled = false, onSelect }: LevelPickerProps) {
  const colors = palette("dark");
  return (
    <View
      accessibilityRole="radiogroup"
      style={[styles.levels, { backgroundColor: colors["bg.surface"] }]}
    >
      {levels.map((level) => {
        const isPicked = level === selected;
        return (
          <Pressable
            key={level}
            accessibilityRole="radio"
            accessibilityLabel={`${levelName(level)} effort`}
            aria-checked={isPicked}
            disabled={disabled}
            onPress={() => onSelect(level)}
            style={[
              styles.level,
              { backgroundColor: isPicked ? colors["bg.surface3"] : "transparent" },
            ]}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={[
                typography("caption"),
                styles.strong,
                { color: isPicked ? colors["text.primary"] : colors["text.secondary"] },
              ]}
            >
              {levelName(level)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  levels: {
    flexDirection: "row",
    borderRadius: tokens.radius.card,
    padding: 3,
  },
  level: {
    // Each is as wide as its name needs, and they share what is left. So seven fit in one row.
    flexGrow: 1,
    flexShrink: 1,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
    borderRadius: tokens.radius.card - 3,
  },
  strong: {
    fontWeight: "600",
  },
});
