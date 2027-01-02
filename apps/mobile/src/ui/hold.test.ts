import { describe, expect, test } from "bun:test";
import { createHold } from "./hold.ts";

function setup() {
  const calls: string[] = [];
  const waiting = new Map<number, () => void>();
  let next = 0;
  const hold = createHold(
    900,
    { confirm: () => calls.push("confirm"), tooShort: () => calls.push("short") },
    {
      set: (run, ms) => {
        expect(ms).toBe(900);
        next += 1;
        waiting.set(next, run);
        return next;
      },
      clear: (handle) => {
        waiting.delete(Number(handle));
      },
    },
  );
  const timeUp = () => {
    const runs = [...waiting.values()];
    waiting.clear();
    for (const run of runs) run();
  };
  return { hold, calls, timeUp };
}

describe("hold to allow", () => {
  test("holding for the full time confirms once, and letting go adds nothing", () => {
    const { hold, calls, timeUp } = setup();
    hold.press();
    timeUp();
    hold.release();
    timeUp();
    expect(calls).toEqual(["confirm"]);
  });

  test("letting go early never confirms", () => {
    const { hold, calls, timeUp } = setup();
    hold.press();
    hold.release();
    timeUp();
    expect(calls).toEqual(["short"]);
  });

  test("two short presses don't add up to one long one", () => {
    const { hold, calls, timeUp } = setup();
    hold.press();
    hold.release();
    hold.press();
    hold.release();
    timeUp();
    expect(calls).toEqual(["short", "short"]);
  });

  test("a second press without a release starts over, and still confirms once", () => {
    const { hold, calls, timeUp } = setup();
    hold.press();
    hold.press();
    timeUp();
    expect(calls).toEqual(["confirm"]);
  });

  test("nothing fires after the button goes away", () => {
    const { hold, calls, timeUp } = setup();
    hold.press();
    hold.cancel();
    timeUp();
    hold.release();
    expect(calls).toEqual([]);
  });

  test("the real clock works too", async () => {
    const result = await new Promise((resolve) => {
      createHold(1, { confirm: () => resolve("yes"), tooShort: () => resolve("no") }).press();
    });
    expect(result).toBe("yes");
    const calls: string[] = [];
    const hold = createHold(1, { confirm: () => calls.push("yes"), tooShort: () => undefined });
    hold.press();
    hold.release();
    await new Promise((resolve) => {
      createHold(5, { confirm: () => resolve("later"), tooShort: () => undefined }).press();
    });
    expect(calls).toEqual([]);
  });
});
