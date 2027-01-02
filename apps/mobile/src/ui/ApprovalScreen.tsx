import type { Approval, ResolveApprovalInput } from "@cockpit/protocol";
import { useRouter } from "expo-router";
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { live, useLive } from "../state/app-live.ts";
import type { Answer } from "../state/live.ts";
import { palette, tokens } from "../theme/tokens.ts";
import { ApprovalSheet } from "./ApprovalSheet.tsx";
import { Button } from "./Button.tsx";
import { typography } from "./colors.ts";
import { outcomeText } from "./copy.ts";

const colors = palette("dark");

export function ApprovalScreen({ id }: { id: string }) {
  const router = useRouter();
  const state = useLive(({ app, answers }) => ({
    approval: app.approvals[id],
    answer: answers[id],
  }));
  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));
  return (
    <ApprovalView
      {...state}
      onClose={close}
      onAnswer={(decision, message) => {
        // The inbox shows how the answer is doing.
        void live.answer(id, { decision, ...(message === undefined ? {} : { message }) });
        close();
      }}
    />
  );
}

export interface ApprovalViewProps {
  approval?: Approval;
  answer?: Answer;
  onAnswer: (decision: ResolveApprovalInput["decision"], message?: string) => void;
  onClose: () => void;
}

export function ApprovalView({ approval, answer, onAnswer, onClose }: ApprovalViewProps) {
  const isOpen = approval?.status === "pending" && !answer?.isSending;
  return (
    <View style={styles.overlay}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close without answering"
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]}
        onPress={onClose}
      />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={styles.sheet}
      >
        {isOpen ? (
          <ApprovalSheet approval={approval} onResolve={onAnswer} />
        ) : (
          <View style={[styles.gone, { backgroundColor: colors["bg.surface"] }]}>
            <Text style={[typography("title2"), { color: colors["text.primary"] }]}>
              {approval?.status === "pending" ? "Your answer is on its way" : outcomeText(approval)}
            </Text>
            <Button label="Close" onPress={onClose} />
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
