import { expect, test } from "bun:test";
import { followApp } from "./follow-app.ts";

test("connects at once, and lets go only while the app is in the back", () => {
  const seen: unknown[] = [];
  let tell = (_: string): void => undefined;
  const stop = followApp(
    { start: async () => void seen.push("start"), setInFront: (is) => void seen.push(is) },
    {
      addEventListener: (_type, listener) => {
        tell = listener;
        return { remove: () => void seen.push("removed") };
      },
    },
  );
  for (const state of ["inactive", "background", "active"]) tell(state);
  stop();
  expect(seen).toEqual(["start", true, false, true, "removed"]);
});
