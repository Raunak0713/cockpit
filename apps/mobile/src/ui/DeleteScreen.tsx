import type { Session } from "@cockpit/protocol";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { live, useLive } from "../state/app-live.ts";
import type { Answer } from "../state/live.ts";
import { palette, tokens } from "../theme/tokens.ts";
import { Button } from "./Button.tsx";
import { typography } from "./colors.ts";
import { deleteText } from "./copy.ts";
import { useScreenInsets } from "./use-screen-insets.ts";

export function DeleteScreen({ id }: { id: string }) {
  const router = useRouter();
  const state = useLive(({ app, removals }) => ({
    ...{ session: app.sessions[id], removal: removals[id] },
  }));
  const onClose = () => (router.canGoBack() ? router.back() : router.replace("/"));
  const onDelete = async () => {
    // The chat may be open below this, and it isn't there any more.
    if (await live.deleteChat(id)) router.dismissTo("/");
  };
  return <DeleteView {...state} onClose={onClose} onDelete={() => void onDelete()} />;
}

export interface DeleteViewProps {
  session?: Session;
  /** While it is being deleted, or why that did not work. */
  removal?: Answer;
  onClose: () => void;
  onDelete: () => void;
}

/** Asks once more, because nothing brings a deleted chat back. */
export function DeleteView({ session, removal, onClose, onDelete }: DeleteViewProps) {
  const colors = palette("dark");
  const insets = useScreenInsets();
  const isSending = removal?.isSending === true;
  return (
    <View style={styles.screen}>
      <Pressable
        accessibilityLabel="Close"
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]}
        onPress={onClose}
      />
      <View
        style={[
          styles.sheet,
          { backgroundColor: colors["bg.surface"], paddingBottom: insets.bottom + 20 },
        ]}
      >
        <Text
          accessibilityRole="header"
          style={[typography("title2"), { color: colors["text.primary"] }]}
        >
          {session ? "Delete this chat?" : "This chat is gone"}
        </Text>
        {session ? (
          <Text style={[typography("body"), { color: colors["text.secondary"] }]}>
            {deleteText(session)}
          </Text>
        ) : null}
        {removal?.problem ? (
          <Text
            accessibilityRole="alert"
            style={[typography("body"), { color: colors["danger.fg"] }]}
          >
            {removal.problem}
          </Text>
        ) : null}
        <View style={styles.actions}>
          <Button label={session ? "Cancel" : "Close"} onPress={onClose} outerStyle={styles.grow} />
          {session ? (
            <Button
              kind="danger"
              label={isSending ? "Deleting…" : "Delete"}
              disabled={isSending}
              onPress={onDelete}
              outerStyle={styles.grow}
            />
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    justifyContent: "flex-end",
  },
  sheet: {
    borderTopLeftRadius: tokens.radius.sheet,
    borderTopRightRadius: tokens.radius.sheet,
    paddingHorizontal: 20,
    paddingTop: 24,
    gap: 12,
  },
  actions: {
    flexDirection: "row",
    gap: 8,
    paddingTop: 8,
  },
  grow: {
    flex: 1,
  },
});
