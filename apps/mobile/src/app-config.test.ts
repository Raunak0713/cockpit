// iOS shows these sentences when it asks for permission. Without one, the app is closed at once.
import { expect, test } from "bun:test";
import app from "../app.json";

const plugins: unknown[] = app.expo.plugins;

test("the camera is for pairing only, and the microphone is never asked for", () => {
  expect(plugins).toContainEqual([
    "expo-camera",
    {
      cameraPermission: "Cockpit uses the camera to scan the pairing code on your Mac.",
      microphonePermission: false,
      recordAudioAndroid: false,
    },
  ]);
});

test("Face ID is explained in the same words wherever it is used", () => {
  const faceIDPermission = "Cockpit uses Face ID to confirm risky approvals.";
  expect(plugins).toContainEqual(["expo-local-authentication", { faceIDPermission }]);
  expect(plugins).toContainEqual(["expo-secure-store", { faceIDPermission }]);
});
