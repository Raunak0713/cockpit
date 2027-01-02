import { expect, test } from "bun:test";
import { withTimer } from "./schedule.ts";

test("runs the work later, unless it is called off", async () => {
  const done: string[] = [];
  await new Promise<void>((resolve) => {
    const callOff = withTimer(() => void done.push("called off"), 1);
    withTimer(() => {
      done.push("ran");
      resolve();
    }, 2);
    callOff();
    expect(done).toEqual([]);
  });
  expect(done).toEqual(["ran"]);
});
