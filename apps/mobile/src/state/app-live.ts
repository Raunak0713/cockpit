import { randomUUID } from "expo-crypto";
import { createURL } from "expo-linking";
import { authenticateAsync } from "expo-local-authentication";
import { useStore } from "zustand";
import { useShallow } from "zustand/react/shallow";
import { createApi } from "../net/api.ts";
import { keychain } from "../net/keychain.ts";
import { openLine } from "../net/open-line.ts";
import { Live, type LiveState } from "./live.ts";

/** The one connection of this app. */
export const live = new Live({
  vault: keychain,
  api: (login) => createApi(login),
  openLine: (login) => openLine(login),
  // Where Face ID is not possible, as in Expo Go, this asks for the passcode.
  askPerson: (promptMessage) => authenticateAsync({ promptMessage }),
  // In Expo Go this holds the address of the Mac, which can change from one day to the next.
  appLink: createURL("/"),
  // Hermes has no crypto of its own.
  newId: () => `cm_${randomUUID()}`,
});

/** Draws again only if one of the values in the picked object is a different one. */
export function useLive<T>(pick: (state: LiveState) => T): T {
  return useStore(live.store, useShallow(pick));
}
