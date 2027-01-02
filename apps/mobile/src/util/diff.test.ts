import { describe, expect, test } from "bun:test";
import type { DiffHunk } from "@cockpit/protocol";
import * as fc from "fast-check";
import { countLines, diffBlocks, firstLines, hunkBlocks, reveal } from "./diff.ts";

const PATCH = `diff --git a/a.ts b/a.ts
index 1..2 100644
--- a/a.ts
+++ b/a.ts
@@ -3,3 +4,3 @@ function hi()
 same
-old 1
-old 2
+new
 same
`;

describe("a patch", () => {
  test("becomes runs of lines, with the place first", () => {
    expect(diffBlocks(PATCH)).toEqual([
      { type: "place", lines: ["Line 4"] },
      { type: "ctx", lines: ["same"] },
      { type: "del", lines: ["old 1", "old 2"] },
      { type: "add", lines: ["new"] },
      { type: "ctx", lines: ["same"] },
    ]);
  });

  test("a changed line that looks like a header is not lost", () => {
    const blocks = diffBlocks("@@ -1 +1 @@\n--- drop table\n+++ count");
    expect(blocks.slice(1)).toEqual([
      { type: "del", lines: ["-- drop table"] },
      { type: "add", lines: ["++ count"] },
    ]);
  });

  test("something else is shown as it is", () => {
    expect(diffBlocks("Binary files differ")).toEqual([
      { type: "ctx", lines: ["Binary files differ"] },
    ]);
    expect(diffBlocks("--- a\n+++ b")).toHaveLength(2);
    expect(diffBlocks("@@ odd")).toEqual([{ type: "place", lines: ["@@ odd"] }]);
  });

  test("every line after the first place is there", () => {
    const line = fc.tuple(fc.constantFrom("+", "-", " "), fc.stringMatching(/^[a-z+@-]{1,8}$/));
    fc.assert(
      fc.property(fc.array(line, { minLength: 1 }), (lines) => {
        const patch = ["@@ -1 +1 @@", ...lines.map(([sign, text]) => sign + text)].join("\n");
        const shown = diffBlocks(patch).flatMap((block) => block.lines);
        expect(shown.slice(1)).toEqual(lines.map(([, text]) => text));
      }),
    );
  });

  test("can be cut, and counted", () => {
    const blocks = diffBlocks(PATCH);
    expect(countLines(blocks)).toBe(6);
    expect(firstLines(blocks, 3)).toEqual([
      { type: "place", lines: ["Line 4"] },
      { type: "ctx", lines: ["same"] },
      { type: "del", lines: ["old 1"] },
    ]);
    expect(firstLines(blocks, 99)).toEqual(blocks);
  });
});

test("hidden characters are spelled out, and ordinary text stays", () => {
  expect(reveal("a\tb\nünï 漢字")).toBe("a\tb\nünï 漢字");
  expect(reveal("x\u202egpj\u200b\r\u001b")).toBe("x\\u{202e}gpj\\u{200b}\\u{d}\\u{1b}");
  expect(diffBlocks("@@ -1 +1 @@\n+a\u202eb")[1]?.lines).toEqual(["a\\u{202e}b"]);
});

test("single lines become blocks, and several places say where they are", () => {
  const hunk = (newStart: number, ...lines: DiffHunk["lines"]): DiffHunk => ({
    ...{ oldStart: 1, oldLines: 1, newLines: 1, newStart, lines },
  });
  const first = hunk(1, { type: "add", text: "a" }, { type: "add", text: "b\u202e" });
  const added = { type: "add" as const, lines: ["a", "b\\u{202e}"] };
  expect(hunkBlocks([first])).toEqual([added]);
  expect(
    hunkBlocks([first, hunk(9, { type: "del", text: "c" }, { type: "ctx", text: "d" })]),
  ).toEqual([
    { type: "place", lines: ["Line 1"] },
    added,
    { type: "place", lines: ["Line 9"] },
    { type: "del", lines: ["c"] },
    { type: "ctx", lines: ["d"] },
  ]);
});
