import { useLocalSearchParams } from "expo-router";
import { ModelScreen } from "../../src/ui/ModelScreen.tsx";

export default function ModelRoute() {
  const { id = "" } = useLocalSearchParams<{ id?: string }>();
  return <ModelScreen key={id} id={id} />;
}
