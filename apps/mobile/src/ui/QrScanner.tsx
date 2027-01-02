import { CameraView, useCameraPermissions } from "expo-camera";
import { Linking, StyleSheet, Text, View } from "react-native";
import { palette, tokens } from "../theme/tokens.ts";
import { Button } from "./Button.tsx";
import { typography } from "./colors.ts";

/** Calls `onScan` for every QR code it sees, also again and again for the same one. */
export function QrScanner({ onScan }: { onScan: (text: string) => void }) {
  const colors = palette("dark");
  const [permission, ask] = useCameraPermissions();
  const frame = [styles.frame, { backgroundColor: colors["bg.surface"] }];
  // Not known yet. It takes a moment, and asking too early would flash.
  if (!permission) return <View style={frame} />;
  if (!permission.granted) {
    return (
      <View style={[frame, styles.ask]}>
        <Text style={[typography("body"), styles.center, { color: colors["text.secondary"] }]}>
          Cockpit needs the camera to scan the code on your Mac.
        </Text>
        {/* iOS asks only once. After a no, only Settings can change it. */}
        {permission.canAskAgain ? (
          <Button label="Use the camera" kind="solid" onPress={() => void ask()} />
        ) : (
          <Button label="Open Settings" onPress={() => void Linking.openSettings()} />
        )}
      </View>
    );
  }
  return (
    <View style={frame}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
        onBarcodeScanned={({ data }) => onScan(data)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    aspectRatio: 1,
    borderRadius: tokens.radius.sheet,
    overflow: "hidden",
  },
  ask: {
    alignItems: "center",
    justifyContent: "center",
    gap: 18,
    padding: 24,
  },
  center: {
    textAlign: "center",
  },
});
