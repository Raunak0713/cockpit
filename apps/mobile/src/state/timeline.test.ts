import { expect, test } from "bun:test";
import type { TimelineItem } from "@cockpit/protocol";
import { isStep, joinEdits } from "./timeline.ts";

const base = { sessionId: "s", seq: 1, createdAt: 1, status: "done" } as const;
const step = (id: string, title: string, name: "edit" | "bash" = "edit"): TimelineItem => ({
  ...{ ...base, id, kind: "tool_call", tool: { callId: id, name, title } },
});
const change = (id: string, ...paths: string[]): TimelineItem => ({
  ...{ ...base, id, kind: "diff" },
  diff: { files: paths.map((path) => ({ path, additions: 1, deletions: 0 })) },
});
const say: TimelineItem = { ...base, id: "say", kind: "assistant_text", text: "Hi" };
/** The path of its change is behind each item that has one. */
const read = (...items: TimelineItem[]) =>
  joinEdits(items).map(({ id, diff }) => [id, ...(diff?.files ?? []).map(({ path }) => path)]);

test("an edit and its change become one", () => {
  expect(read(step("a", "Edit x.ts"), change("b", "x.ts"), say)).toEqual([["a", "x.ts"], ["say"]]);
});

test("edits that ran at once each get their own change", () => {
  const edits = [step("a", "Edit x.ts"), step("b", "Write y.ts")];
  expect(read(...edits, change("c", "x.ts"), change("d", "y.ts"))).toEqual([
    ["a", "x.ts"],
    ["b", "y.ts"],
  ]);
  const same = [step("a", "Edit x.ts"), change("b", "x.ts"), step("c", "Edit x.ts")];
  expect(read(...same, change("d", "x.ts"))).toEqual([
    ["a", "x.ts"],
    ["c", "x.ts"],
  ]);
});

test("a change that belongs to no edit stays on its own", () => {
  const alone = (...items: TimelineItem[]) => expect(read(...items).at(-1)?.[0]).toBe("z");
  alone(change("z", "x.ts"));
  alone(step("a", "Edit max.ts"), change("z", "x.ts"));
  alone(step("a", "cat x.ts", "bash"), change("z", "x.ts"));
  alone(step("a", "Edit x.ts"), say, change("z", "x.ts"));
  alone(step("a", "Edit x.ts"), change("z", "x.ts", "y.ts"));
  alone(step("a", "Edit x.ts"), change("b", "x.ts"), change("z", "x.ts"));
});

test("only what an agent does on its way is a step", () => {
  expect([step("a", "ls", "bash"), change("b", "x"), say].map(isStep)).toEqual([true, true, false]);
  expect(isStep({ ...say, kind: "thinking" })).toBe(true);
});
