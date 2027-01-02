import type { Approval, ResolveApprovalInput } from "@cockpit/protocol";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { type Form, withoutSecrets } from "../state/answer-form.ts";
import { live, useLive } from "../state/app-live.ts";
import type { Answer, Found } from "../state/live.ts";
import { palette, tokens } from "../theme/tokens.ts";
import { ApprovalSheet } from "./ApprovalSheet.tsx";
import { Button } from "./Button.tsx";
import { typography } from "./colors.ts";
import { outcomeText } from "./copy.ts";
import { useScreenInsets } from "./use-screen-insets.ts";

const colors = palette("dark");

export function ApprovalScreen({ id }: { id: string }) {
  const router = useRouter();
  const { phase, status, ...state } = useLive(({ app, answers, phase, status }) => ({
    ...{ approval: app.approvals[id], answer: answers[id], phase, status },
  }));
  const [found, setFound] = useState<Found>({});
  const isKnown = state.approval !== undefined;
  // Asked again when the connection changes, because that may be why it did not work.
  useEffect(() => {
    if (isKnown || phase !== "paired" || status === "unpaired") return;
    let isWanted = true;
    void live.findApproval(id).then((next) => {
      if (isWanted) setFound(next);
    });
    return () => {
      isWanted = false;
    };
  }, [id, isKnown, phase, status]);
  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));
  return (
    <ApprovalView
      {...state}
      {...(isKnown || phase === "unpaired" ? {} : { found })}
      onClose={close}
      onOpenChat={(sessionId) => router.replace(`/session/${sessionId}`)}
      draft={live.forms.get(id)}
      onDraft={(form) => {
        if (state.approval) live.forms.set(id, withoutSecrets(state.approval, form));
      }}
      onAnswer={(input) => {
        // The inbox shows how the answer is doing.
        void live.answer(id, input);
        close();
      }}
    />
  );
}

export interface ApprovalViewProps {
  approval?: Approval;
  answer?: Answer;
  /** For a request that this phone doesn't know: what the Mac has said about it so far. */
  found?: Found;
  draft?: Form;
  onDraft?: (form: Form) => void;
  onAnswer: (input: ResolveApprovalInput) => void;
  onClose: () => void;
  onOpenChat?: (sessionId: string) => void;
}

/** What to say instead of a request that can be answered. */
function goneText(approval: Approval | undefined, found: Found | undefined): string {
  if (approval) {
    return approval.status === "pending" ? "Your answer is on its way" : outcomeText(approval);
  }
  if (found?.problem) return found.problem;
  // One that still waits shows up by itself in a moment.
  if (found && found.approval?.status !== undefined && found.approval.status !== "pending") {
    return outcomeText(found.approval);
  }
  return found ? "Loading" : outcomeText(undefined);
}

export function ApprovalView({
  approval,
  answer,
  found,
  draft,
  onDraft,
  onAnswer,
  onClose,
  onOpenChat,
}: ApprovalViewProps) {
  const chat = found?.approval?.status === "pending" ? undefined : found?.approval?.sessionId;
  const isOpen = approval?.status === "pending" && !answer?.isSending;
  const insets = useScreenInsets();
  return (
    <View style={[styles.overlay, { paddingTop: insets.top }]}>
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
          <ApprovalSheet key={approval.id} {...{ approval, draft, onDraft }} onResolve={onAnswer} />
        ) : (
          <View style={[styles.gone, { backgroundColor: colors["bg.surface"] }]}>
            <Text style={[typography("title2"), { color: colors["text.primary"] }]}>
              {goneText(approval, found)}
            </Text>
            {chat && onOpenChat ? (
              <Button kind="solid" label="Open the chat" onPress={() => onOpenChat(chat)} />
            ) : null}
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
    flexShrink: 1,
  },
  gone: {
    borderTopLeftRadius: tokens.radius.sheet,
    borderTopRightRadius: tokens.radius.sheet,
    padding: 24,
    paddingBottom: 40,
    gap: 20,
  },
});
