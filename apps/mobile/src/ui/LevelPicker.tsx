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
    <View accessibilityRole="radiogroup" style={styles.levels}>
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
              { backgroundColor: isPicked ? colors["bg.surface3"] : colors["bg.surface"] },
            ]}
          >
            <Text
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
    flexWrap: "wrap",
    gap: 8,
  },
  level: {
    minWidth: 64,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    borderRadius: tokens.radius.pill,
  },
  strong: {
    fontWeight: "600",
  },
});
