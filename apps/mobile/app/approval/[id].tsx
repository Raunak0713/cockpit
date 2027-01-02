import { useLocalSearchParams } from "expo-router";
import { ApprovalScreen } from "../../src/ui/ApprovalScreen.tsx";

export default function ApprovalRoute() {
  const { id = "" } = useLocalSearchParams<{ id?: string }>();
  return <ApprovalScreen key={id} id={id} />;
}
