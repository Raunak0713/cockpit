import { useLocalSearchParams } from "expo-router";
import { linkFromParams } from "../src/net/pair-steps.ts";
import { PairScreen } from "../src/ui/PairScreen.tsx";

export default function PairRoute() {
  const link = linkFromParams(useLocalSearchParams());
  // A second link starts over, instead of being ignored.
  return <PairScreen key={link ?? "camera"} link={link} />;
}
