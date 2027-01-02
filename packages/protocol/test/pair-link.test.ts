import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import { cockpitAddress, pairLink, parsePairLink } from "../src/pair-link.ts";

const url = "https://my-mac.example.ts.net";
const token = "abcdefghij_KLMNOPQ-1";

describe("cockpitAddress", () => {
  test.each([
    ["my-mac.example.ts.net", url],
    [" HTTPS://My-Mac.example.ts.net/ ", url],
    ["my-mac.example.ts.net:8443", `${url}:8443`],
    ["a", "https://a"],
    ["9mac.ts9:1", "https://9mac.ts9:1"],
    ["my-mac.example.ts.net:12345", `${url}:12345`],
  ])("%p is %p", (text, address) => {
    expect(cockpitAddress(text)).toBe(address);
  });

  test.each([
    "",
    "http://my-mac.ts.net",
    "my-mac.ts.net/path",
    "me@my-mac.ts.net",
    "my mac",
    "my-mac.ts.net:123456",
    "my-mac.ts.net:",
    "-x",
    "x.",
    "my-mac.ts.net?x",
  ])("%p is not an address", (text) => {
    expect(cockpitAddress(text)).toBeNull();
  });
});

describe("the link in the QR code", () => {
  test("has the form that the plan gives", () => {
    expect(pairLink({ url, token })).toBe(
      `cockpit://pair?v=1&url=https%3A%2F%2Fmy-mac.example.ts.net&token=${token}`,
    );
  });

  test("the phone reads what the Mac wrote", () => {
    for (const address of [url, `${url}:8443`]) {
      expect(parsePairLink(pairLink({ url: address, token }))).toEqual({ url: address, token });
    }
    expect(parsePairLink(` cockpit://pair/?token=${token}&url=${url}&v=1&new=x `)).toEqual({
      ...{ url, token },
    });
  });

  test.each([
    "",
    "https://example.com",
    "cockpit://pair",
    "cockpit://session?v=1",
    `xcockpit://pair?v=1&url=${url}&token=${token}`,
    `cockpit://pair?v=2&url=${url}&token=${token}`,
    `cockpit://pair?url=${url}&token=${token}`,
    `cockpit://pair?v=1&url=${url}`,
    `cockpit://pair?v=1&token=${token}`,
    `cockpit://pair?v=1&url=${url}&token=short`,
    `cockpit://pair?v=1&url=${url}&token=${"x".repeat(201)}`,
    `cockpit://pair?v=1&url=${url}&token=${token}%0A`,
    `cockpit://pair?v=1&url=http://my-mac.ts.net&token=${token}`,
    `cockpit://pair?v=1&url=my-mac.ts.net&token=${token}`,
    `cockpit://pair?v=1&url=https://good.ts.net@evil.example&token=${token}`,
    `cockpit://pair?v=1&url=${url}&url=https://evil.example&token=${token}`,
    `cockpit://pair?v=1&url=%E0%A4%A&token=${token}`,
  ])("refuses %p", (text) => {
    expect(parsePairLink(text)).toBeNull();
  });

  test("never throws", () => {
    fc.assert(
      fc.property(fc.string(), (text) => {
        expect(parsePairLink(`cockpit://pair?${text}`)).toBeNull();
      }),
    );
  });
});
