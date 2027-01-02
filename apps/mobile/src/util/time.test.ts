import { expect, test } from "bun:test";
import { timeAgo } from "./time.ts";

const MINUTE = 60_000;

test.each([
  [-5_000, "now"],
  [MINUTE - 1, "now"],
  [MINUTE, "1m"],
  [60 * MINUTE - 1, "59m"],
  [60 * MINUTE, "1h"],
  [24 * 60 * MINUTE - 1, "23h"],
  [24 * 60 * MINUTE, "1d"],
  [90 * 24 * 60 * MINUTE, "90d"],
])("%d ms ago is shown as %s", (ms, shown) => {
  expect(timeAgo(ms)).toBe(shown);
});
