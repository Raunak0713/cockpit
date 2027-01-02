import { parsePairLink } from "@cockpit/protocol";
import Constants from "expo-constants";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { keychain } from "../net/keychain.ts";
import { loadLogin, saveLogin } from "../net/login.ts";
import { PairError, type PairSecret, pairWith } from "../net/pair.ts";
import { firstStep, type PairStep, readTyped } from "../net/pair-steps.ts";
import { live } from "../state/app-live.ts";
import { palette, tokens } from "../theme/tokens.ts";
import { Button } from "./Button.tsx";
import { typography } from "./colors.ts";
import { Icon } from "./Icon.tsx";
import { PressableScale } from "./PressableScale.tsx";
import { QrScanner } from "./QrScanner.tsx";
import { useScreenInsets } from "./use-screen-insets.ts";

export interface PairStepViewProps {
  step: PairStep;
  onScan?: (text: string) => void;
  onPair?: (url: string, secret: PairSecret) => void;
  onStep?: (step: PairStep) => void;
  onClose?: () => void;
}

const colors = palette("dark");

function Heading({ title, detail }: { title: string; detail: string }) {
  return (
    <View style={styles.heading}>
      <Text
        accessibilityRole="header"
        style={[typography("largeTitle"), { color: colors["text.primary"] }]}
      >
        {title}
      </Text>
      <Text style={[typography("body"), { color: colors["text.secondary"] }]}>{detail}</Text>
    </View>
  );
}

function TypeByHand({ onPair, onStep }: Pick<PairStepViewProps, "onPair" | "onStep">) {
  const [address, setAddress] = useState("");
  const [code, setCode] = useState("");
  const ready = readTyped(address, code);
  const field = [
    styles.field,
    { color: colors["text.primary"], backgroundColor: colors["bg.surface"] },
  ];
  return (
    <>
      <Heading title="Type the code" detail="Both are in the terminal, below the QR code." />
      <TextInput
        value={address}
        onChangeText={setAddress}
        placeholder="Address"
        accessibilityLabel="Address of your Mac"
        placeholderTextColor={colors["text.tertiary"]}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        style={field}
      />
      <TextInput
        value={code}
        onChangeText={setCode}
        placeholder="6-digit code"
        accessibilityLabel="6-digit code"
        placeholderTextColor={colors["text.tertiary"]}
        keyboardType="number-pad"
        style={field}
      />
      <Button
        kind="signal"
        label="Pair"
        disabled={!ready}
        onPress={() => ready && onPair?.(ready.url, ready.secret)}
      />
      <Button label="Scan instead" onPress={() => onStep?.({ name: "scan" })} />
    </>
  );
}

/** One step of pairing. Keeps nothing itself but what is being typed. */
export function PairStepView({ step, onScan, onPair, onStep, onClose }: PairStepViewProps) {
  switch (step.name) {
    case "scan":
      return (
        <>
          <Heading
            title="Pair with your Mac"
            detail="On your Mac, run “bun run cockpitd pair”, then point the camera at the code."
          />
          <QrScanner onScan={(text) => onScan?.(text)} />
          {step.problem ? (
            <Text
              accessibilityRole="alert"
              style={[typography("caption"), { color: colors["danger.fg"] }]}
            >
              {step.problem}
            </Text>
          ) : null}
          <Button label="Type it instead" onPress={() => onStep?.({ name: "type" })} />
        </>
      );
    case "type":
      return <TypeByHand onPair={onPair} onStep={onStep} />;
    case "confirm": {
      const { url, token } = step.link;
      return (
        <>
          <Heading
            title="Pair with this Mac?"
            detail="A link opened this. Go on only if you made the code yourself just now."
          />
          <Text selectable style={[typography("code"), { color: colors["text.primary"] }]}>
            {url.replace("https://", "")}
          </Text>
          <Button kind="signal" label="Pair" onPress={() => onPair?.(url, { token })} />
          <Button label="Cancel" onPress={onClose} />
        </>
      );
    }
    case "waiting":
      return (
        <>
          <Heading title="Now say yes on your Mac" detail="The terminal asks about this phone." />
          <Button label="Cancel" onPress={onClose} />
        </>
      );
    case "failed":
      return (
        <>
          <Heading title="That didn’t work" detail={step.message} />
          <Button kind="signal" label="Try again" onPress={() => onStep?.({ name: "scan" })} />
        </>
      );
    case "done":
      return (
        <>
          <Heading title="Paired" detail={`This phone can now reach ${step.daemonName}.`} />
          <Button kind="signal" label="Done" onPress={onClose} />
        </>
      );
  }
}

/** `link` is set if a link from outside the app opened this screen. */
export function PairScreen({ link }: { link?: string }) {
  const router = useRouter();
  const insets = useScreenInsets();
  const [step, setStep] = useState(() => firstStep(link));
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const pair = async (url: string, secret: PairSecret) => {
    // The camera reports the same code many times.
    if (request.current) return;
    const current = new AbortController();
    request.current = current;
    setStep({ name: "waiting" });
    try {
      const name = Constants.deviceName ?? "";
      const old = await loadLogin(keychain);
      const login = await pairWith(url, secret, name, { old, signal: current.signal });
      await saveLogin(keychain, login);
      live.connect(login);
      setStep({ name: "done", daemonName: login.daemonName });
    } catch (error) {
      if (current.signal.aborted) return;
      const message =
        error instanceof PairError ? error.message : "The login could not be saved on this phone.";
      setStep({ name: "failed", message });
    } finally {
      request.current = null;
    }
  };
  const scan = (text: string) => {
    const found = parsePairLink(text);
    if (found) void pair(found.url, { token: found.token });
    else setStep({ name: "scan", problem: "That is not a code from Cockpit." });
  };
  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: colors["bg.canvas"], paddingTop: insets.top }]}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <PressableScale accessibilityLabel="Close" onPress={close} style={styles.close}>
        <Icon name="close" color={colors["text.primary"]} size={18} />
      </PressableScale>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 16 }]}
        keyboardShouldPersistTaps="handled"
      >
        <PairStepView step={step} onScan={scan} onPair={pair} onStep={setStep} onClose={close} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  close: {
    width: 44,
    height: 44,
    marginLeft: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  content: {
    paddingHorizontal: 20,
    gap: 16,
  },
  heading: {
    gap: 8,
    marginVertical: 12,
  },
  field: {
    minHeight: 52,
    paddingHorizontal: 16,
    borderRadius: tokens.radius.card,
    fontSize: 17,
  },
});
