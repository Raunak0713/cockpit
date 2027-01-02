import { useLocalSearchParams } from "expo-router";
import { DeleteScreen } from "../../src/ui/DeleteScreen.tsx";

export default function DeleteRoute() {
  const { id = "" } = useLocalSearchParams<{ id?: string }>();
  return <DeleteScreen key={id} id={id} />;
}
