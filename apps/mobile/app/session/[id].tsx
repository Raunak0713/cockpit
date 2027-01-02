import { useLocalSearchParams } from "expo-router";
import { SessionScreen } from "../../src/ui/SessionScreen.tsx";

export default function SessionRoute() {
  const { id = "" } = useLocalSearchParams<{ id?: string }>();
  return <SessionScreen key={id} id={id} />;
}
