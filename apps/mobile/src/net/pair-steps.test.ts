import { describe, expect, test } from "bun:test";
import { pairLink } from "@cockpit/protocol";
import { firstStep, linkFromParams, readTyped } from "./pair-steps.ts";

const link = { url: "https://my-mac.example.ts.net", token: "abcdefghij_KLMNOPQ-1" };

describe("where it begins", () => {
  test("with the camera, unless a link opened it", () => {
    expect(firstStep()).toEqual({ name: "scan" });
    expect(firstStep(pairLink(link))).toEqual({ name: "confirm", link });
    expect(firstStep("cockpit://pair?v=1")).toMatchObject({ name: "failed" });
  });

  test("the router's parameters become the link again", () => {
    expect(linkFromParams({})).toBeUndefined();
    expect(linkFromParams({ other: "x" })).toBeUndefined();
    expect(linkFromParams({ v: "1", ...link })).toBe(pairLink(link));
    const twice = linkFromParams({ v: "1", url: [link.url, "https://evil.example"], token: "t" });
    expect(firstStep(twice)).toMatchObject({ name: "failed" });
  });
});

describe("typing by hand", () => {
  test("the code may have a space or a dash", () => {
    for (const code of ["123456", "123 456", " 123-456 "]) {
      expect(readTyped("My-Mac.example.ts.net", code)).toEqual({
        ...{ url: link.url, secret: { code: "123456" } },
      });
    }
  });

  test.each([
    ["", "123456"],
    ["my mac", "123456"],
    ["my-mac.example.ts.net", ""],
    ["my-mac.example.ts.net", "12345"],
    ["my-mac.example.ts.net", "1234567"],
    ["my-mac.example.ts.net", "12345x"],
  ])("%p with %p is not ready", (address, code) => {
    expect(readTyped(address, code)).toBeNull();
  });
});
