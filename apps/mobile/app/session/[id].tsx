import { useLocalSearchParams } from "expo-router";
import { useLive } from "../../src/state/app-live.ts";
import { SessionPreview } from "../../src/ui/SessionPreview.tsx";
import { SessionScreen } from "../../src/ui/SessionScreen.tsx";

export default function SessionRoute() {
  const { id = "" } = useLocalSearchParams<{ id?: string }>();
  const { session } = useLive(({ app }) => ({ session: app.sessions[id] }));
  return session ? <SessionPreview session={session} /> : <SessionScreen id={id} />;
}
