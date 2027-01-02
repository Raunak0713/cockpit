import { describe, expect, test } from "bun:test";
import type { Approval, ApprovalQuestion } from "@cockpit/protocol";
import {
  answerFrom,
  type Field,
  fieldsOf,
  givenFor,
  pick,
  withoutSecrets,
  write,
} from "./answer-form.ts";
import { mockApproval } from "./mock.ts";

const ask = (extra: Partial<Approval>): Approval => ({ ...mockApproval, ...extra });
const only = (approval: Approval): Field => {
  const [field] = fieldsOf(approval);
  if (!field) throw new Error("no field");
  return field;
};
const questions = (...all: Array<Partial<ApprovalQuestion>>): Approval =>
  ask({
    kind: "question",
    questions: all.map((each, n) => ({ id: `q${n}`, question: `Number ${n}?`, ...each })),
  });
const colours = { options: [{ label: "red" }, { label: "blue" }] };

describe("one choice", () => {
  const approval = ask({ kind: "select", options: ["red", "blue"] });
  const field = only(approval);

  test("is complete once an option is picked, and the last pick counts", () => {
    expect(answerFrom(approval, {})).toBeNull();
    const red = pick(field, {}, "red");
    expect(answerFrom(approval, red)).toEqual({ decision: "allow_once", value: "red" });
    expect(answerFrom(approval, pick(field, red, "blue"))?.value).toBe("blue");
    expect(answerFrom(approval, pick(field, red, "red"))?.value).toBe("red");
  });

  test("offers no text box", () => {
    expect(field).toMatchObject({ canWrite: false, canPickSeveral: false });
    expect(field.options.map(({ label }) => label)).toEqual(["red", "blue"]);
    expect(only(ask({ kind: "select", options: undefined })).options).toEqual([]);
  });
});

describe("a text", () => {
  test("needs words, and goes out exactly as typed", () => {
    const approval = ask({ kind: "input", placeholder: "main" });
    const field = only(approval);
    expect(field).toMatchObject({ canWrite: true, isLong: false, placeholder: "main" });
    expect(answerFrom(approval, {})).toBeNull();
    expect(answerFrom(approval, write(field, {}, "  "))).toBeNull();
    expect(answerFrom(approval, write(field, {}, " a b "))?.value).toBe(" a b ");
  });

  test("starts from what the agent suggests", () => {
    const approval = ask({ kind: "input", prefill: "v1" });
    expect(answerFrom(approval, {})?.value).toBe("v1");
    expect(answerFrom(approval, write(only(approval), {}, ""))).toBeNull();
  });

  test("a long one may be emptied", () => {
    const approval = ask({ kind: "editor", prefill: "old\ntext" });
    const field = only(approval);
    expect(field.isLong).toBe(true);
    expect(answerFrom(approval, {})?.value).toBe("old\ntext");
    expect(answerFrom(approval, write(field, {}, ""))).toEqual({
      ...{ decision: "allow_once", value: "" },
    });
  });
});

describe("several questions", () => {
  test("all of them need an answer", () => {
    const approval = questions(colours, {});
    const [first, second] = fieldsOf(approval);
    if (!first || !second) throw new Error("two fields");
    expect(first).toMatchObject({ question: "Number 0?", canWrite: false });
    expect(second.canWrite).toBe(true);
    const half = pick(first, {}, "red");
    expect(answerFrom(approval, half)).toBeNull();
    expect(answerFrom(approval, write(second, half, " ok "))).toEqual({
      ...{ decision: "allow_once", answers: { q0: ["red"], q1: ["ok"] } },
    });
    expect(answerFrom(ask({ kind: "question" }), {})).toBeNull();
  });

  test("several options can be picked and put back, next to an own text", () => {
    const approval = questions({ ...colours, multiSelect: true, allowOther: true });
    const field = only(approval);
    const both = pick(field, pick(field, {}, "red"), "blue");
    expect(answerFrom(approval, both)?.answers).toEqual({ q0: ["red", "blue"] });
    expect(answerFrom(approval, pick(field, both, "red"))?.answers).toEqual({ q0: ["blue"] });
    const more = write(field, both, "green");
    expect(answerFrom(approval, more)?.answers).toEqual({ q0: ["red", "blue", "green"] });
    const same = write(field, both, "red");
    expect(answerFrom(approval, same)?.answers).toEqual({ q0: ["red", "blue"] });
    expect(givenFor(field, pick(field, more, "red")).text).toBe("green");
  });

  test("where one answer fits, a pick and an own text replace each other", () => {
    const field = only(questions({ ...colours, allowOther: true }));
    const typed = write(field, pick(field, {}, "red"), "green");
    expect(givenFor(field, typed)).toEqual({ picked: [], text: "green" });
    expect(givenFor(field, pick(field, typed, "blue"))).toEqual({ picked: ["blue"], text: "" });
    const picked = pick(field, {}, "red");
    expect(givenFor(field, write(field, picked, " ")).picked).toEqual(["red"]);
  });

  test("a secret is never kept", () => {
    const approval = questions({ isSecret: true }, {});
    const form = { q0: { picked: [], text: "key" }, q1: { picked: [], text: "name" } };
    expect(fieldsOf(approval).map(({ isSecret }) => isSecret)).toEqual([true, false]);
    expect(withoutSecrets(approval, form)).toEqual({ q1: form.q1 });
  });
});

test("a plain yes needs nothing else", () => {
  expect(fieldsOf(mockApproval)).toEqual([]);
  expect(answerFrom(mockApproval, {})).toEqual({ decision: "allow_once" });
});
