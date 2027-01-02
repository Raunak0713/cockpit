import * as SecureStore from "expo-secure-store";
import type { Vault } from "./login.ts";

// Never leaves this phone, not even in a backup that is restored on another one.
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export const keychain: Vault = {
  get: (key) => SecureStore.getItemAsync(key, options),
  set: (key, value) => SecureStore.setItemAsync(key, value, options),
  remove: (key) => SecureStore.deleteItemAsync(key, options),
};
