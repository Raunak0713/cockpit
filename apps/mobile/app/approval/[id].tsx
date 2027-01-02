import { useLocalSearchParams, useRouter } from "expo-router";
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { findMockApproval } from "../../src/state/mock.ts";
import { palette, tokens } from "../../src/theme/tokens.ts";
import { ApprovalSheet } from "../../src/ui/ApprovalSheet.tsx";
import { Button } from "../../src/ui/Button.tsx";
import { typography } from "../../src/ui/colors.ts";

export default function ApprovalRoute() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const colors = palette("dark");
  const approval = findMockApproval(id);
  return (
    <View style={styles.overlay}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close without answering"
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]}
        onPress={() => router.back()}
      />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={styles.sheet}
      >
        {approval ? (
          <ApprovalSheet approval={approval} onResolve={() => router.back()} />
        ) : (
          <View style={[styles.gone, { backgroundColor: colors["bg.surface"] }]}>
            <Text style={[typography("title2"), { color: colors["text.primary"] }]}>
              This request is no longer waiting
            </Text>
            <Button label="Close" onPress={() => router.back()} />
          </View>
        )}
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
  gone: {
    borderTopLeftRadius: tokens.radius.sheet,
    borderTopRightRadius: tokens.radius.sheet,
    padding: 24,
    paddingBottom: 40,
    gap: 20,
  },
});
