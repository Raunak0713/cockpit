// The phone's login for one Mac. Spec: PLAN.md M2-03.
import { cockpitAddress, isNonEmptyString, isRecord } from "@cockpit/protocol";

export interface Login {
  /** Such as `https://my-mac.example.ts.net`. */
  url: string;
  token: string;
  deviceId: string;
  daemonId: string;
  /** What to call the Mac. */
  daemonName: string;
}

/** A place that other apps can't read, such as the iPhone's keychain. */
export interface Vault {
  get: (key: string) => Promise<string | null>;
  set: (key: string, value: string) => Promise<void>;
  remove: (key: string) => Promise<void>;
}

export const LOGIN_KEY = "cockpit.login";

function isLogin(v: unknown): v is Login {
  if (!isRecord(v)) return false;
  const texts = [v.url, v.token, v.deviceId, v.daemonId, v.daemonName];
  // The token is sent to this address, so it must be one that we would have saved.
  return texts.every(isNonEmptyString) && cockpitAddress(String(v.url)) === v.url;
}

export function saveLogin(vault: Vault, login: Login): Promise<void> {
  return vault.set(LOGIN_KEY, JSON.stringify(login));
}

/** Null if the phone isn't paired, or what was saved can't be used. Then it has to pair again. */
export async function loadLogin(vault: Vault): Promise<Login | null> {
  const text = await vault.get(LOGIN_KEY);
  if (text === null) return null;
  try {
    const value: unknown = JSON.parse(text);
    return isLogin(value) ? value : null;
  } catch {
    return null;
  }
}

export function forgetLogin(vault: Vault): Promise<void> {
  return vault.remove(LOGIN_KEY);
}
