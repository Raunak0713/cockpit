import { useLocalSearchParams } from "expo-router";
import { SessionScreen } from "../../src/ui/SessionScreen.tsx";

export default function SessionRoute() {
  const params = useLocalSearchParams<{ id?: string }>();
  return <SessionScreen id={params.id ?? "s_pi_migrate"} />;
}
