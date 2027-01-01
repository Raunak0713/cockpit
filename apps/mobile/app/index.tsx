import { Link } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { palette, tokens } from "../src/theme/tokens.ts";
import { typography } from "../src/ui/colors.ts";

export default function IndexScreen() {
  const colors = palette("dark");
  return (
    <View style={[styles.container, { backgroundColor: colors["bg.canvas"] }]}>
      <Text style={[typography("chip"), styles.eyebrow, { color: colors["accent.pi"] }]}>
        COCKPIT · PHASE 1
      </Text>
      <Text style={[typography("largeTitle"), { color: colors["text.primary"] }]}>
        Unified phone control for pi, Codex &amp; Claude
      </Text>
      <Text style={[typography("body"), { color: colors["text.secondary"] }]}>
        Design system is live. Open the Design Lab to inspect tokens, primitives and states on this
        device.
      </Text>
      <Link href="/design" asChild>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open Design Lab"
          style={[styles.button, { backgroundColor: colors["primary.bg"] }]}
        >
          <Text style={[typography("button"), { color: colors["primary.fg"] }]}>
            Open Design Lab
          </Text>
        </Pressable>
      </Link>
      <Text style={[typography("caption"), { color: colors["text.tertiary"] }]}>
        Mock inbox, session timeline and approval sheet land in the next commits.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 24,
    justifyContent: "center",
    gap: 14,
  },
  eyebrow: {
    letterSpacing: 1.5,
  },
  button: {
    height: 52,
    borderRadius: tokens.radius.input,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
  },
});
