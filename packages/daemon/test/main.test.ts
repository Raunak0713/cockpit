import { describe, expect, test } from "bun:test";
import pkg from "../package.json";
import { banner, DAEMON_NAME, DAEMON_VERSION, main } from "../src/main.ts";

describe("daemon entry", () => {
  test("version matches package.json", () => {
    expect(DAEMON_VERSION).toBe(pkg.version);
  });

  test("banner names the daemon and version", () => {
    expect(banner()).toBe(`${DAEMON_NAME} ${DAEMON_VERSION}`);
  });

  test("the version command prints the banner exactly once", async () => {
    const calls: string[] = [];
    const original = console.log;
    console.log = (...args: unknown[]) => {
      calls.push(args.map(String).join(" "));
    };
    try {
      await main(["version"]);
    } finally {
      console.log = original;
    }
    expect(calls).toEqual([`${DAEMON_NAME} ${DAEMON_VERSION}`]);
  });
});
