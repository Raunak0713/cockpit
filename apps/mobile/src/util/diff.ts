import type { DiffHunk } from "@cockpit/protocol";

export interface DiffBlock {
  type: "add" | "del" | "ctx" | "place";
  /** Without the signs in front of the lines. */
  lines: string[];
}

/** Spells out what can't be seen, so that text can't look like something else. Keeps line breaks and tabs. */
export function reveal(text: string): string {
  return text.replace(/(?![\n\t])[\p{Cc}\p{Cf}\u2028\u2029]/gu, (c) => {
    return `\\u{${c.codePointAt(0)?.toString(16)}}`;
  });
}

const FILE_HEADER = /^(diff |index |--- |\+\+\+ )/;

function read(line: string): [DiffBlock["type"], string] {
  if (line.startsWith("@@")) {
    const start = /\+(\d+)/.exec(line)?.[1];
    return ["place", start ? `Line ${start}` : line];
  }
  if (line.startsWith("+")) return ["add", line.slice(1)];
  if (line.startsWith("-")) return ["del", line.slice(1)];
  return ["ctx", line.startsWith(" ") ? line.slice(1) : line];
}

/** A patch as runs of lines of one kind. Whatever isn't understood is shown as it is. */
export function diffBlocks(patch: string): DiffBlock[] {
  const lines = patch.replace(/\r?\n$/, "").split(/\r?\n/);
  const firstPlace = lines.findIndex((line) => line.startsWith("@@"));
  const blocks: DiffBlock[] = [];
  lines.forEach((line, n) => {
    // The name of the file is already above the patch.
    if (n < firstPlace && FILE_HEADER.test(line)) return;
    const [type, text] = read(line);
    const last = blocks.at(-1);
    if (last?.type === type) last.lines.push(reveal(text));
    else blocks.push({ type, lines: [reveal(text)] });
  });
  return blocks;
}

/** The first lines of a long patch. */
export function firstLines(blocks: DiffBlock[], count: number): DiffBlock[] {
  let left = count;
  return blocks.flatMap(({ type, lines }) => {
    const some = lines.slice(0, left);
    left -= some.length;
    return some.length > 0 ? [{ type, lines: some }] : [];
  });
}

export const countLines = (blocks: DiffBlock[]): number =>
  blocks.reduce((sum, { lines }) => sum + lines.length, 0);

/** The same for changes that come as single lines. */
export function hunkBlocks(hunks: DiffHunk[]): DiffBlock[] {
  return hunks.flatMap(({ newStart, lines }) => {
    const place: DiffBlock = { type: "place", lines: [`Line ${newStart}`] };
    const blocks: DiffBlock[] = [];
    for (const { type, text } of lines) {
      const last = blocks.at(-1);
      if (last?.type === type) last.lines.push(reveal(text));
      else blocks.push({ type, lines: [reveal(text)] });
    }
    return hunks.length > 1 ? [place, ...blocks] : blocks;
  });
}
