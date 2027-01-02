// Reads and makes patches in the standard format. Spec: PLAN.md M3-03.
import type { DiffHunk } from "@cockpit/protocol";
import { parsePatch, type StructuredPatchHunk, structuredPatch } from "diff";

export interface FileDiff {
  path: string;
  additions: number;
  deletions: number;
  hunks: DiffHunk[];
}

type LineType = DiffHunk["lines"][number]["type"];

/** One file of an approval, with its patch as text. */
export interface FilePatch {
  path: string;
  additions: number;
  deletions: number;
  diff: string;
}

/** Finding the smallest change between very different texts could take minutes. */
const MAX_EDITS = 2_000;
const NOWHERE = "/dev/null";

const LINE_TYPES: Record<string, LineType | undefined> = {
  ...{ "+": "add", "-": "del", " ": "ctx" },
};

function toHunk({ oldStart, oldLines, newStart, newLines, lines }: StructuredPatchHunk): DiffHunk {
  return {
    ...{ oldStart, oldLines, newStart, newLines },
    lines: lines.flatMap((line) => {
      // The rest only says that a file has no final new line.
      const type = LINE_TYPES[line.charAt(0)];
      return type ? [{ type, text: line.slice(1) }] : [];
    }),
  };
}

function count(hunks: DiffHunk[], wanted: LineType): number {
  return hunks.flatMap(({ lines }) => lines).filter(({ type }) => type === wanted).length;
}

/** Empty if the text is not a patch. */
export function readPatch(patch: string): FileDiff[] {
  let files: ReturnType<typeof parsePatch>;
  try {
    files = parsePatch(patch);
  } catch {
    return [];
  }
  return files.flatMap(({ oldFileName, newFileName, hunks }) => {
    const path = newFileName && newFileName !== NOWHERE ? newFileName : oldFileName;
    if (!path || hunks.length === 0) return [];
    const read = hunks.map(toHunk);
    return [{ path, additions: count(read, "add"), deletions: count(read, "del"), hunks: read }];
  });
}

const splitLines = (text: string): string[] => {
  const lines = text.split("\n");
  if (lines.at(-1) === "") lines.pop();
  return lines;
};

/** Everything out, everything in. */
function replaceAll(before: string, after: string): StructuredPatchHunk[] {
  const [old, next] = [splitLines(before), splitLines(after)];
  const lines = [...old.map((line) => `-${line}`), ...next.map((line) => `+${line}`)];
  return [{ oldStart: 1, newStart: 1, oldLines: old.length, newLines: next.length, lines }];
}

/** What changes in one file. A new file has an empty `before`. */
export function makePatch(path: string, before: string, after: string): FilePatch {
  const options = { context: 3, maxEditLength: MAX_EDITS };
  const found = structuredPatch(path, path, before, after, undefined, undefined, options);
  const hunks = found?.hunks ?? replaceAll(before, after);
  // The format counts an empty place from the line before it.
  const from = (start: number, lines: number) => (lines === 0 && start > 0 ? start - 1 : start);
  const text = hunks.map(({ oldStart, oldLines, newStart, newLines, lines }) =>
    [
      `@@ -${from(oldStart, oldLines)},${oldLines} +${from(newStart, newLines)},${newLines} @@`,
      ...lines,
      "",
    ].join("\n"),
  );
  const read = hunks.map(toHunk);
  return {
    ...{ path, additions: count(read, "add"), deletions: count(read, "del") },
    diff: `--- ${path}\n+++ ${path}\n${text.join("")}`,
  };
}
