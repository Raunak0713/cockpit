import type { Approval } from "@cockpit/protocol";
import { useRouter } from "expo-router";
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from "react-native";
import { palette } from "../../src/theme/tokens.ts";
import { mockApproval } from "../../src/state/mock.ts";
import { AmbientBackground } from "../../src/ui/AmbientBackground.tsx";
import { ApprovalSheet } from "../../src/ui/ApprovalSheet.tsx";

export default function ApprovalRoute() {
  const router = useRouter();
  const colors = palette("dark");
  const approval: Approval = { ...mockApproval, status: "pending" };
  return (
    <View style={[styles.overlay, { backgroundColor: colors["bg.canvas"] }]}>
      <AmbientBackground />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close approval sheet"
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]}
        onPress={() => router.back()}
      />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.sheet}
      >
        <ApprovalSheet approval={approval} onResolve={() => router.back()} />
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
  },
  sheet: {
    width: "100%",
  },
});
