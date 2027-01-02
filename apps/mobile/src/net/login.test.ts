import { expect, mock, test } from "bun:test";
import { forgetLogin, LOGIN_KEY, type Login, loadLogin, saveLogin, type Vault } from "./login.ts";

const login: Login = {
  ...{ url: "https://my-mac.example.ts.net", token: "d_1.secret" },
  ...{ deviceId: "d_1", daemonId: "d_2", daemonName: "My Mac" },
};

function memory() {
  const values = new Map<string, string>();
  const vault: Vault = {
    get: async (key) => values.get(key) ?? null,
    set: async (key, value) => void values.set(key, value),
    remove: async (key) => void values.delete(key),
  };
  return { values, vault };
}

test("a login is kept until it is forgotten", async () => {
  const { vault, values } = memory();
  expect(await loadLogin(vault)).toBeNull();
  await saveLogin(vault, login);
  // Another name would sign out every phone that is paired.
  expect([...values.keys()]).toEqual(["cockpit.login"]);
  expect(await loadLogin(vault)).toEqual(login);
  await forgetLogin(vault);
  expect(await loadLogin(vault)).toBeNull();
  expect(values.size).toBe(0);
});

test.each([
  "{",
  "null",
  "1",
  "{}",
  JSON.stringify({ ...login, token: "" }),
  JSON.stringify({ ...login, daemonName: undefined }),
  JSON.stringify({ ...login, url: "http://my-mac.example.ts.net" }),
  JSON.stringify({ ...login, url: "my-mac.example.ts.net" }),
])("a damaged login counts as none: %p", async (text) => {
  const { vault, values } = memory();
  values.set(LOGIN_KEY, text);
  expect(await loadLogin(vault)).toBeNull();
});

test("the keychain keeps it on this phone only", async () => {
  const calls: unknown[][] = [];
  mock.module("expo-secure-store", () => ({
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: 6,
    getItemAsync: async (...args: unknown[]) => {
      calls.push(["get", ...args]);
      return "value";
    },
    setItemAsync: async (...args: unknown[]) => void calls.push(["set", ...args]),
    deleteItemAsync: async (...args: unknown[]) => void calls.push(["remove", ...args]),
  }));
  const { keychain } = await import("./keychain.ts");
  await keychain.set("k", "v");
  expect(await keychain.get("k")).toBe("value");
  await keychain.remove("k");
  const options = { keychainAccessible: 6 };
  expect(calls).toEqual([
    ["set", "k", "v", options],
    ["get", "k", options],
    ["remove", "k", options],
  ]);
});
