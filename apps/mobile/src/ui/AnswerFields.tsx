import { useRef } from "react";
import { type LayoutChangeEvent, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { type Field, type Form, givenFor, pick, write } from "../state/answer-form.ts";
import { palette, tokens } from "../theme/tokens.ts";
import { typography } from "./colors.ts";
import { Icon } from "./Icon.tsx";

export interface AnswerFieldsProps {
  fields: Field[];
  /** What the text box of a request without a question of its own is for. */
  title: string;
  form: Form;
  onChange: (form: Form) => void;
  /** Somebody types in the box that is this far down. */
  onWriting?: (y: number) => void;
  mode?: "dark" | "light";
}

/** Options to pick and boxes to type in. */
export function AnswerFields({
  fields,
  title,
  form,
  onChange,
  onWriting,
  mode = "dark",
}: AnswerFieldsProps) {
  const colors = palette(mode);
  const tops = useRef<Record<string, number>>({});
  const noteTop =
    (key: string) =>
    ({ nativeEvent }: LayoutChangeEvent) => {
      tops.current[key] = nativeEvent.layout.y;
    };
  const topOf = (key: string) => tops.current[key] ?? 0;
  return fields.map((field) => {
    const { picked, text } = givenFor(field, form);
    const hasOptions = field.options.length > 0;
    return (
      <View key={field.id} onLayout={noteTop(field.id)} style={styles.field}>
        {field.header ? (
          <Text style={[typography("caption"), { color: colors["text.tertiary"] }]}>
            {field.header}
          </Text>
        ) : null}
        {field.question ? (
          <Text style={[typography("bodyStrong"), { color: colors["text.primary"] }]}>
            {field.question}
          </Text>
        ) : null}
        {field.options.map(({ label, description }) => {
          const isPicked = picked.includes(label);
          return (
            <Pressable
              key={label}
              accessibilityRole={field.canPickSeveral ? "checkbox" : "radio"}
              accessibilityLabel={description ? `${label}, ${description}` : label}
              aria-checked={isPicked}
              onPress={() => onChange(pick(field, form, label))}
              style={[
                styles.option,
                {
                  backgroundColor: colors[isPicked ? "bg.surface3" : "bg.surface2"],
                  borderColor: isPicked ? colors["text.primary"] : "transparent",
                },
              ]}
            >
              <View style={styles.grow}>
                <Text style={[typography("body"), { color: colors["text.primary"] }]}>{label}</Text>
                {description ? (
                  <Text style={[typography("caption"), { color: colors["text.secondary"] }]}>
                    {description}
                  </Text>
                ) : null}
              </View>
              <View style={styles.mark}>
                {isPicked ? <Icon name="check" color={colors["text.primary"]} size={15} /> : null}
              </View>
            </Pressable>
          );
        })}
        {field.canWrite ? (
          <TextInput
            value={text}
            onLayout={noteTop(`${field.id} box`)}
            onFocus={() => onWriting?.(topOf(field.id) + topOf(`${field.id} box`))}
            onChangeText={(next) => onChange(write(field, form, next))}
            placeholder={
              field.placeholder ?? (hasOptions ? "Or type something else" : "Type your answer")
            }
            placeholderTextColor={colors["text.tertiary"]}
            accessibilityLabel={`Your answer: ${field.question ?? title}`}
            multiline={field.isLong}
            secureTextEntry={field.isSecret}
            autoCapitalize={field.isSecret ? "none" : "sentences"}
            autoCorrect={!field.isSecret}
            style={[
              typography("body"),
              styles.input,
              field.isLong ? styles.long : null,
              { backgroundColor: colors["bg.surface2"], color: colors["text.primary"] },
            ]}
          />
        ) : null}
      </View>
    );
  });
}

const styles = StyleSheet.create({
  field: {
    gap: 8,
  },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 50,
    borderWidth: 1,
    borderRadius: tokens.radius.input,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  grow: {
    flex: 1,
  },
  mark: {
    width: 16,
  },
  input: {
    minHeight: 50,
    borderRadius: tokens.radius.input,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  long: {
    minHeight: 120,
    maxHeight: 220,
    textAlignVertical: "top",
  },
});
