import { expect, test } from "bun:test";
import { type Block, readMarkdown, type Span } from "./markdown.ts";

const LOOK = { code: ["<", ">"], strong: ["[", "]"], soft: ["{", "}"], plain: ["", ""] } as const;

/** Code is shown between angle brackets, bold between square ones and slanted between curly ones. */
const line = (spans: Span[]) =>
  spans.map(({ look, text }) => LOOK[look][0] + text + LOOK[look][1]).join("");
const show = (block: Block) => {
  if (block.kind === "code") return `<${block.text}>`;
  if (block.kind === "item") return `${block.depth}${block.mark} ${line(block.spans)}`;
  return `${block.kind === "heading" ? "# " : ""}${line(block.spans)}`;
};
const read = (text: string) => readMarkdown(text).map(show);

test("regression: backticks around code don't show up in a message", () => {
  expect(read("Updated `hello.txt` to read `Goodbye`.")).toEqual([
    "Updated <hello.txt> to read <Goodbye>.",
  ]);
  expect(read("`a`")).toEqual(["<a>"]);
});

test("regression: a block of code stands on its own, without its fences and its language", () => {
  const text = "Run:\n```bash\nls\n\npwd\n```\nDone";
  expect(read(text)).toEqual(["Run:", "<ls\n\npwd>", "Done"]);
  expect(readMarkdown(text)[1]).toMatchObject({ kind: "code", language: "bash" });
  expect(read("```\na `b` c\n```")).toEqual(["<a `b` c>"]);
  expect(readMarkdown("```\na\n```")[0]).toMatchObject({ language: "" });
});

test("code may hold shorter fences, and may be indented with its list", () => {
  expect(read("````\n```\na\n```\n````")).toEqual(["<```\na\n```>"]);
  expect(read("- Run\n  ```sh\n  ls\n    -a\n  ```")).toEqual(["0• Run", "<ls\n  -a>"]);
});

test("a block that is still being written is already code", () => {
  expect(read("Run:\n```bash\nls")).toEqual(["Run:", "<ls>"]);
  expect(read("```bash")).toEqual([]);
});

test("whatever has no partner stays as it is", () => {
  for (const text of ["plain", "a ` b", "a `b\nc` d", "``", "a ** b", "2 * 3 * 4", "#1 is first"]) {
    expect(read(text)).toEqual([text]);
  }
  expect(read("")).toEqual([]);
});

test("names with underscores and stars in code are left alone", () => {
  expect(read("snake_case_name and `a **b** c`")).toEqual(["snake_case_name and <a **b** c>"]);
});

test("bold, slanted and headings lose their marks", () => {
  expect(read("## Done ##\nA **big** and __bold__ and *thin* word")).toEqual([
    "# Done",
    "A [big] and [bold] and {thin} word",
  ]);
});

test("a list keeps its marks, its numbers and its steps to the right", () => {
  expect(read("Two:\n- a\n* b\n  - c\n\n1. one\n12) two\n- [ ] open\n- [x] shut")).toEqual([
    ...["Two:", "0• a", "0• b", "1• c", "01. one", "012. two", "0☐ open", "0☑ shut"],
  ]);
});

test("a line that belongs to a list item stays with it", () => {
  expect(read("- a\n  more\n\nnew")).toEqual(["0• a\nmore", "new"]);
});

test("an empty line starts a new paragraph, and a rule only parts them", () => {
  expect(read("a\nb\n\n\nc\n\n---\n\nd")).toEqual(["a\nb", "c", "d"]);
});

test("a link shows where it goes, because it can't be tapped", () => {
  expect(read("See [the docs](https://bun.sh/a) now")).toEqual([
    "See the docs (https://bun.sh/a) now",
  ]);
  expect(read("[https://bun.sh](https://bun.sh)")).toEqual(["https://bun.sh"]);
});

test("a table keeps its columns, which only line up as code", () => {
  const table = "| a | b |\n|---|---|\n| 1 | 2 |";
  expect(read(`Look:\n${table}\nDone`)).toEqual(["Look:", `<${table}>`, "Done"]);
  expect(read("| alone")).toEqual(["| alone"]);
});

test("every part knows where it begins, so drawing it again keeps its place", () => {
  const places = readMarkdown("a\n\na\n\n`b` `b`").flatMap((block) =>
    block.kind === "code" ? [block.at] : [block.at, ...block.spans.map(({ at }) => at)],
  );
  expect(readMarkdown("a\n\na").map(({ at }) => at)).toEqual([0, 2]);
  expect(places).toEqual([0, 0, 2, 0, 4, 0, 3, 4]);
});
