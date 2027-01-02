export interface Span {
  text: string;
  look: "plain" | "code" | "strong" | "soft";
  /** Where it begins in its block. */
  at: number;
}

/** `at` is the line on which a block begins. */
export type Block =
  | { kind: "text" | "heading"; spans: Span[]; at: number }
  | { kind: "item"; spans: Span[]; at: number; mark: string; depth: number }
  | { kind: "code"; text: string; language: string; at: number };

const FENCE = /^( *)(`{3,})([^`]*)$/;
const HEADING = /^#{1,6} +(.+?)(?: +#+)?$/;
const ITEM = /^( *)(?:[-*+]|(\d{1,4})[.)]) +(?:\[([ xX])\] +)?(.*)$/;
const RULE = /^ *([-*_])(?: *\1){2,} *$/;
const TABLE = /^ *\|.*\| *$/;
const SPAN =
  /`([^`\n]+)`|\*\*(\S|\S[^\n]*?\S)\*\*|\b__(\S|\S[^\n]*?\S)__\b|\*([^\s*]|[^\s*][^*\n]*[^\s*])\*|\[([^\]\n]+)\]\(([^()\s]+)\)/g;

function readSpans(text: string): Span[] {
  const spans: Span[] = [];
  let done = 0;
  const add = (look: Span["look"], part: string, at: number) => {
    if (part) spans.push({ look, text: part, at });
  };
  for (const match of text.matchAll(SPAN)) {
    const [all, code, bold, alsoBold, soft, label = "", address] = match;
    const strong = bold ?? alsoBold;
    add("plain", text.slice(done, match.index), done);
    if (code) add("code", code, match.index);
    else if (strong) add("strong", strong, match.index);
    else if (soft) add("soft", soft, match.index);
    else add("plain", label === address ? label : `${label} (${address})`, match.index);
    done = match.index + all.length;
  }
  add("plain", text.slice(done), done);
  return spans;
}

/**
 * The parts of Markdown that agents write. Anything else stays as it was written, and a block of
 * code that is still being written already counts as code.
 */
export function readMarkdown(text: string): Block[] {
  const lines = text.split("\n");
  const blocks: Block[] = [];
  /** The lines of the paragraph or list item that is being read. */
  let open: { lines: string[]; at: number; item?: { mark: string; depth: number } } | null = null;
  const close = () => {
    if (!open) return;
    const { item, at } = open;
    const spans = readSpans(open.lines.join("\n"));
    blocks.push(item ? { kind: "item", ...item, spans, at } : { kind: "text", spans, at });
    open = null;
  };
  for (let n = 0; n < lines.length; n++) {
    const at = n;
    const line = lines[n] ?? "";
    const [, indent = "", fence, language = ""] = FENCE.exec(line) ?? [];
    if (fence) {
      close();
      const inside: string[] = [];
      for (n++; n < lines.length && lines[n]?.trim() !== fence; n++) inside.push(lines[n] ?? "");
      const code = inside.map((each) =>
        each.startsWith(indent) ? each.slice(indent.length) : each,
      );
      if (code.length > 0) {
        blocks.push({ kind: "code", text: code.join("\n"), language: language.trim(), at });
      }
      continue;
    }
    if (TABLE.test(line) && TABLE.test(lines[n + 1] ?? "")) {
      close();
      while (TABLE.test(lines[n + 1] ?? "")) n++;
      blocks.push({ kind: "code", text: lines.slice(at, n + 1).join("\n"), language: "table", at });
      continue;
    }
    const heading = HEADING.exec(line)?.[1];
    if (heading || line.trim() === "" || RULE.test(line)) {
      close();
      if (heading) blocks.push({ kind: "heading", spans: readSpans(heading), at });
      continue;
    }
    const item = ITEM.exec(line);
    if (item) {
      close();
      const [, space = "", number, box, rest = ""] = item;
      const mark = number ? `${number}.` : box === undefined ? "•" : box === " " ? "☐" : "☑";
      open = {
        lines: [rest],
        at,
        item: { mark, depth: Math.min(3, Math.floor(space.length / 2)) },
      };
    } else if (open) {
      open.lines.push(open.item ? line.trim() : line);
    } else {
      open = { lines: [line], at };
    }
  }
  close();
  return blocks;
}
