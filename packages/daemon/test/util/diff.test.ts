import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import { makePatch, readPatch } from "../../src/util/diff.ts";

describe("readPatch", () => {
  test("counts and keeps the lines of each place", () => {
    const patch =
      "--- a.txt\n+++ a.txt\n@@ -1,2 +1,2 @@\n mango\n-pear\n+plum\n@@ -9 +9,2 @@\n x\n+y\n";
    expect(readPatch(patch)).toEqual([
      {
        ...{ path: "a.txt", additions: 2, deletions: 1 },
        hunks: [
          {
            ...{ oldStart: 1, oldLines: 2, newStart: 1, newLines: 2 },
            lines: [
              { type: "ctx", text: "mango" },
              { type: "del", text: "pear" },
              { type: "add", text: "plum" },
            ],
          },
          {
            ...{ oldStart: 9, oldLines: 1, newStart: 9, newLines: 2 },
            lines: [
              { type: "ctx", text: "x" },
              { type: "add", text: "y" },
            ],
          },
        ],
      },
    ]);
  });

  test("names a new, a deleted and a renamed file", () => {
    const patch = [
      "--- /dev/null\n+++ new.txt\n@@ -0,0 +1 @@\n+a\n",
      "--- old.txt\n+++ /dev/null\n@@ -1 +0,0 @@\n-a\n",
      "--- from.txt\n+++ to.txt\n@@ -1 +1 @@\n-a\n+b\n",
    ].join("");
    expect(readPatch(patch).map(({ path }) => path)).toEqual(["new.txt", "old.txt", "to.txt"]);
  });

  test("leaves out the remark about a missing final new line", () => {
    const [file] = readPatch(makePatch("a", "x", "y").diff);
    expect(file?.hunks[0]?.lines.map(({ text }) => text)).toEqual(["x", "y"]);
  });

  test.each(["", "hello", "--- a\n+++ a\n", "@@ -1 +1 @@\nbroken", "@@ -1,9 +1,9 @@\n-a\n"])(
    "gives nothing for %j",
    (patch) => {
      expect(readPatch(patch)).toEqual([]);
    },
  );
});

describe("makePatch", () => {
  test("a new file is all additions", () => {
    const made = makePatch("new.txt", "", "a\nb\n");
    expect(made).toMatchObject({ path: "new.txt", additions: 2, deletions: 0 });
    expect(made.diff).toBe("--- new.txt\n+++ new.txt\n@@ -0,0 +1,2 @@\n+a\n+b\n");
  });

  test("no change gives no places", () => {
    expect(makePatch("a", "x\n", "x\n")).toMatchObject({ additions: 0, deletions: 0 });
  });

  test("very different texts are replaced as a whole, and nothing is left out", () => {
    const lines = (word: string) =>
      Array.from({ length: 3_000 }, (_, n) => `${word} ${n}\n`).join("");
    const made = makePatch("big", lines("old"), lines("new"));
    expect(made).toMatchObject({ additions: 3_000, deletions: 3_000 });
    expect(readPatch(made.diff)[0]).toMatchObject({ additions: 3_000, deletions: 3_000 });
    expect(made.diff).toContain("@@ -1,3000 +1,3000 @@");
    expect(makePatch("big", "", lines("new"))).toMatchObject({ additions: 3_000, deletions: 0 });
    expect(makePatch("big", lines("old"), "").diff).toContain("@@ -1,3000 +0,0 @@");
  });

  test("property: what it makes can be read back", () => {
    const body = fc
      .array(fc.constantFrom("a", "b", "", "-c", "+d", "@@ e"))
      .map((l) => l.join("\n"));
    fc.assert(
      fc.property(body, body, (before, after) => {
        const made = makePatch("f", before, after);
        const read = readPatch(made.diff)[0];
        expect(read?.additions ?? 0).toBe(made.additions);
        expect(read?.deletions ?? 0).toBe(made.deletions);
      }),
    );
  });
});
