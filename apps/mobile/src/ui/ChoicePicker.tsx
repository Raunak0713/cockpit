import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { matches } from "../state/new-chat.ts";
import { palette, tokens } from "../theme/tokens.ts";
import { typography } from "./colors.ts";
import { Icon } from "./Icon.tsx";

/** More rows than this are found by searching. */
const MAX_ROWS = 30;

export interface Choice {
  id: string;
  title: string;
  detail: string;
}

export interface ChoicePickerProps {
  /** What is picked here, such as "folder". */
  what: string;
  choices: Choice[];
  selected?: string;
  onSelect: (id: string) => void;
}

/** One row with what is picked. A tap opens the whole list with a search. */
export function ChoicePicker({ what, choices, selected, onSelect }: ChoicePickerProps) {
  const colors = palette("dark");
  const [wantsOpen, setWantsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const picked = choices.find(({ id }) => id === selected);
  const isOpen = wantsOpen || !picked;
  const found = choices.filter(({ title, detail }) => matches(`${title} ${detail}`, query.trim()));
  const rows = isOpen ? found.slice(0, MAX_ROWS) : picked ? [picked] : [];
  const close = () => {
    setWantsOpen(false);
    setQuery("");
  };
  return (
    <View style={[styles.group, { backgroundColor: colors["bg.surface"] }]}>
      {isOpen ? (
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={`Search ${choices.length} ${what}s`}
          placeholderTextColor={colors["text.tertiary"]}
          accessibilityLabel={`Search ${what}s`}
          autoCapitalize="none"
          autoCorrect={false}
          style={[typography("body"), styles.search, { color: colors["text.primary"] }]}
        />
      ) : null}
      <View accessibilityRole={isOpen ? "radiogroup" : undefined}>
        {rows.map(({ id, title, detail }) => {
          const isPicked = id === selected;
          return (
            <Pressable
              key={id}
              accessibilityRole={isOpen ? "radio" : "button"}
              accessibilityLabel={isOpen ? `${title}, ${detail}` : `Change ${what}: ${title}`}
              accessibilityState={isOpen ? { checked: isPicked } : undefined}
              onPress={() => {
                if (!isOpen) return setWantsOpen(true);
                onSelect(id);
                close();
              }}
              style={styles.row}
            >
              <View style={styles.grow}>
                <Text
                  numberOfLines={1}
                  style={[typography("bodyStrong"), { color: colors["text.primary"] }]}
                >
                  {title}
                </Text>
                <Text
                  numberOfLines={1}
                  ellipsizeMode="middle"
                  style={[typography("caption"), { color: colors["text.secondary"] }]}
                >
                  {detail}
                </Text>
              </View>
              {isOpen ? (
                isPicked && <Icon name="check" color={colors["text.primary"]} size={17} />
              ) : (
                <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
                  Change
                </Text>
              )}
            </Pressable>
          );
        })}
      </View>
      {isOpen && found.length !== rows.length ? (
        <Text style={[typography("caption"), styles.more, { color: colors["text.tertiary"] }]}>
          {found.length - rows.length} more. Search to find them.
        </Text>
      ) : null}
      {isOpen && found.length === 0 ? (
        <Text style={[typography("caption"), styles.more, { color: colors["text.tertiary"] }]}>
          Nothing found
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: {
    borderRadius: tokens.radius.card,
    paddingVertical: 4,
  },
  search: {
    minHeight: 48,
    paddingHorizontal: 16,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 60,
    paddingHorizontal: 16,
  },
  grow: {
    flex: 1,
  },
  more: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
});
