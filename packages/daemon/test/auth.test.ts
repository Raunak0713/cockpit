import { afterAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  Authenticator,
  addDevice,
  checkAddress,
  FAILURE_WINDOW_MS,
  hostName,
  isLoopback,
  isSameOrigin,
  MAX_FAILURES,
  SEEN_EVERY_MS,
} from "../src/auth.ts";
import { Store } from "../src/store.ts";
import { fakeClock } from "./helpers/clock.ts";
import { quietLog, tempFolders } from "./helpers/samples.ts";

const folders = tempFolders();
afterAll(folders.clean);

function start() {
  const path = join(folders.make(), "state.db");
  const store = new Store({ path, log: quietLog().log });
  const clock = fakeClock();
  const auth = new Authenticator(store, clock.now);
  const phone = addDevice(store, "My iPhone", 1);
  const code = (header: string | null): string => {
    try {
      return auth.check(header).id;
    } catch (error) {
      return error instanceof Error && "code" in error ? String(error.code) : "other";
    }
  };
  return { path, store, clock, auth, phone, code };
}

describe("tokens", () => {
  test("the right token names its device", () => {
    const { auth, phone } = start();
    const device = { id: phone.id, name: "My iPhone", createdAt: 1 };
    expect(auth.check(`Bearer ${phone.token}`)).toEqual(device);
    expect(auth.check(`bearer ${phone.token}`)).toMatchObject(device);
  });

  test("a token holds 32 random bytes, and only its hash is kept", () => {
    const { path, store, phone } = start();
    const secret = phone.token.split(".")[1] ?? "";
    expect(Buffer.from(secret, "base64url")).toHaveLength(32);
    expect(addDevice(store, "x", 1).token).not.toBe(phone.token);
    expect(store.getDevice(phone.id)?.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    store.close();
    expect(readFileSync(path).includes(secret)).toBe(false);
  });

  test("anything else is refused", () => {
    const { store, phone, code } = start();
    const other = addDevice(store, "Other", 1);
    const secret = phone.token.split(".")[1];
    for (const header of [
      null,
      "",
      phone.token,
      "Bearer ",
      `Bearer ${phone.id}`,
      `Bearer ${phone.id}.`,
      `Bearer ${phone.id}.wrong`,
      `Bearer ${other.id}.${secret}`,
      `Bearer d_unknown.${secret}`,
      `Bearer ${phone.token}.x`,
    ]) {
      expect(code(header)).toBe("unauthorized");
    }
  });

  test("a device that doesn't exist can't get in with an empty secret", () => {
    expect(start().code("Bearer d_unknown.")).toBe("unauthorized");
  });

  test("a removed device is refused", () => {
    const { store, phone, code } = start();
    expect(store.revokeDevice(phone.id, 5)).toBe(true);
    expect(store.revokeDevice(phone.id, 6)).toBe(false);
    expect(store.revokeDevice("d_unknown", 6)).toBe(false);
    expect(code(`Bearer ${phone.token}`)).toBe("unauthorized");
  });

  test("the last visit is saved, at most once a minute", () => {
    const { store, clock, phone, code } = start();
    const visit = (ms: number) => {
      clock.advance(ms);
      code(`Bearer ${phone.token}`);
      return store.getDevice(phone.id)?.device.lastSeenAt;
    };
    expect(visit(10)).toBe(10);
    expect(visit(SEEN_EVERY_MS - 1)).toBe(10);
    expect(visit(1)).toBe(10 + SEEN_EVERY_MS);
  });
});

describe("the limit on wrong tokens", () => {
  test("stops guessing, and never the paired phone", () => {
    const { clock, auth, phone, code } = start();
    for (let i = 0; i < MAX_FAILURES; i++) {
      expect(code("Bearer a.b")).toBe("unauthorized");
      clock.advance(1_000);
    }
    expect(() => auth.check("Bearer a.b")).toThrow(
      expect.objectContaining({
        code: "rate_limited",
        message: "Too many wrong attempts.",
        detail: { retryAfter: 50 },
      }),
    );
    expect(code(`Bearer ${phone.token}`)).toBe(phone.id);
    clock.advance(FAILURE_WINDOW_MS - MAX_FAILURES * 1_000 - 1);
    expect(code("Bearer a.b")).toBe("rate_limited");
    clock.advance(1);
    expect(code("Bearer a.b")).toBe("unauthorized");
    expect(code("Bearer a.b")).toBe("rate_limited");
  });

  test("a request without a token is not a guess", () => {
    const { auth, code } = start();
    expect(() => auth.check(null)).toThrow("Pair this phone with your Mac first.");
    for (let i = 0; i <= MAX_FAILURES; i++) expect(code(null)).toBe("unauthorized");
    expect(code("Bearer a.b")).toBe("unauthorized");
  });

  test("uses the limits we chose", () => {
    expect([MAX_FAILURES, FAILURE_WINDOW_MS, SEEN_EVERY_MS]).toEqual([10, 60_000, 60_000]);
  });
});

describe("hosts and origins", () => {
  test.each([
    ["127.0.0.1:4318", "127.0.0.1"],
    ["LocalHost", "localhost"],
    ["my-mac.example.ts.net:443", "my-mac.example.ts.net"],
    ["[::1]:4318", "::1"],
    ["localhost:1", "localhost"],
    ["[fd7a:10::1]", "fd7a:10::1"],
    ["", null],
    ["a b", null],
    ["user@localhost", null],
    ["localhost/x", null],
    ["localhost:", null],
    ["localhost:123456", null],
  ])("the name in %p is %p", (header, name) => {
    expect(hostName(header)).toBe(name);
  });

  test.each([
    ["http://127.0.0.1:4318", "127.0.0.1:4318", true],
    ["https://my-mac.ts.net", "my-mac.ts.net", true],
    ["https://my-mac.ts.net", "My-Mac.ts.net:443", true],
    ["http://localhost:3000", "localhost:4318", false],
    ["http://localhost", "127.0.0.1", false],
    ["https://evil.example", "my-mac.ts.net", false],
    ["https://my-mac.ts.net.evil.example", "my-mac.ts.net", false],
    ["null", "localhost", false],
    ["", "localhost", false],
    ["file://localhost", "localhost", false],
    ["https://", "localhost", false],
  ])("origin %p with host %p: %p", (origin, host, same) => {
    expect(isSameOrigin(origin, host)).toBe(same);
  });

  test("an address needs a known host, and no foreign origin", () => {
    const known = new Set(["localhost"]);
    const check = (headers: Record<string, string>) => () =>
      checkAddress(new Headers(headers), known);
    expect(check({ host: "localhost:1" })).not.toThrow();
    expect(check({ host: "localhost:1", origin: "http://localhost:1" })).not.toThrow();
    const refused = { code: "forbidden", message: "This address is not allowed." };
    const wrong: Array<Record<string, string>> = [{}, { host: "evil.example" }, { host: "a b" }];
    for (const headers of wrong) {
      expect(check(headers)).toThrow(expect.objectContaining(refused));
    }
    expect(check({ host: "localhost:1", origin: "https://evil.example" })).toThrow(
      expect.objectContaining({ code: "forbidden", message: "Web pages can't use Cockpit." }),
    );
  });

  test("only this Mac counts as loopback", () => {
    expect(["127.0.0.1", "localhost", "::1"].every(isLoopback)).toBe(true);
    expect(["0.0.0.0", "::", "192.168.1.2", "100.64.0.1", ""].some(isLoopback)).toBe(false);
  });
});
