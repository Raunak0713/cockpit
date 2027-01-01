import { StyleSheet, Text, View } from "react-native";

export default function IndexScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.eyebrow}>COCKPIT</Text>
      <Text style={styles.title}>Unified phone control for pi, Codex &amp; Claude</Text>
      <Text style={styles.body}>
        Phase 1 scaffold is running on Expo SDK 58. Design system and mock screens land next.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#070709",
    paddingHorizontal: 24,
    justifyContent: "center",
    gap: 12,
  },
  eyebrow: {
    color: "#F5B759",
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 1.5,
  },
  title: {
    color: "rgba(255,255,255,0.94)",
    fontSize: 30,
    lineHeight: 34,
    fontWeight: "700",
  },
  body: {
    color: "rgba(255,255,255,0.62)",
    fontSize: 16,
    lineHeight: 23,
  },
});
