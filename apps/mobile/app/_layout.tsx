import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { AppState } from "react-native";
import { live } from "../src/state/app-live.ts";
import { followApp } from "../src/state/follow-app.ts";
import { palette } from "../src/theme/tokens.ts";

const canvas = { backgroundColor: palette("dark")["bg.canvas"] };

const SHEET = {
  presentation: "transparentModal",
  animation: "slide_from_bottom",
  contentStyle: { backgroundColor: "transparent" },
} as const;

/** So that the inbox lies under whatever a notification opens, and going back leads there. */
export const unstable_settings = { initialRouteName: "index" };

export default function RootLayout() {
  useEffect(() => followApp(live, AppState), []);
  return (
    <>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: canvas }}>
        {/* These slide over the screen you came from, so you keep your place. */}
        <Stack.Screen name="approval/[id]" options={SHEET} />
        <Stack.Screen name="delete/[id]" options={SHEET} />
        <Stack.Screen name="new-session" options={{ presentation: "modal" }} />
        <Stack.Screen name="model/[id]" options={{ presentation: "modal" }} />
        <Stack.Screen name="rules" options={{ presentation: "modal" }} />
        <Stack.Screen name="notifications" options={{ presentation: "modal" }} />
        <Stack.Screen name="pair" options={{ presentation: "modal" }} />
      </Stack>
    </>
  );
}
