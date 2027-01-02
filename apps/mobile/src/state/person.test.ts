import { expect, test } from "bun:test";
import { checkPerson, type PersonResult } from "./person.ts";

const CANCELLED = "Nothing was allowed, because you didn't confirm that it's you.";
const NO_PASSCODE = "Set a passcode on this phone first. Risky requests need it.";

test("the owner may go on, and sees what is asked", async () => {
  const asked: string[] = [];
  const ask = async (question: string): Promise<PersonResult> => {
    asked.push(question);
    return { success: true };
  };
  expect(await checkPerson(ask, 'Allow "Delete the build folder"?')).toBeNull();
  expect(asked).toEqual(['Allow "Delete the build folder"?']);
});

test.each([
  ["user_cancel", CANCELLED],
  ["authentication_failed", CANCELLED],
  ["lockout", CANCELLED],
  ["something new", CANCELLED],
  ["passcode_not_set", NO_PASSCODE],
  ["not_enrolled", NO_PASSCODE],
  ["not_available", NO_PASSCODE],
])("%p stops the answer", async (error, problem) => {
  expect(await checkPerson(async () => ({ success: false, error }), "x")).toBe(problem);
});

test("a check that breaks is a no", async () => {
  const broken = async () => {
    throw new Error("broken");
  };
  expect(await checkPerson(broken, "x")).toBe(CANCELLED);
});
