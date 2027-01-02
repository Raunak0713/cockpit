import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Space for the notch and the home bar, with a sensible minimum on phones without them. */
export function useScreenInsets(): { top: number; bottom: number } {
  const insets = useSafeAreaInsets();
  return { top: Math.max(insets.top, 12) + 4, bottom: Math.max(insets.bottom, 12) };
}
