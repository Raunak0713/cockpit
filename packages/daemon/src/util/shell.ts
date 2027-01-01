// Small shell reader for risk labels. It finds the commands in a line; it does not expand or run
// anything. Spec: PLAN.md M0-05. When it cannot follow the text it says so with `complete: false`.

export interface Redirect {
  op: string;
  target: string;
  /** Text of a here-document. */
  body?: string;
}

export interface ShellCommand {
  /** Words with quotes removed. Substitutions keep their source text. */
  words: string[];
  redirects: Redirect[];
  /** Reads the output of the command before it. */
  piped: boolean;
  /** Commands inside `$(…)`, backticks and `<(…)` used by this one. */
  nested: ShellCommand[];
}

export interface ParsedShell {
  commands: ShellCommand[];
  complete: boolean;
}

export const MAX_SHELL_CHARS = 50_000;
const MAX_DEPTH = 10;
const REDIRECT = /&>>|&>|<<<|<<-|<<|<&|<>|<|>>|>\||>&|>/y;

interface HereDoc {
  redirect: Redirect;
  live: boolean;
}

class Reader {
  private pos = 0;
  private word: string | null = null;
  private wordQuoted = false;
  private redirectOp: string | null = null;
  private current: ShellCommand = { words: [], redirects: [], piped: false, nested: [] };
  private readonly hereDocs: HereDoc[] = [];
  readonly result: ParsedShell = { commands: [], complete: true };

  constructor(
    private readonly src: string,
    private readonly depth: number,
  ) {}

  readCommands(): ParsedShell {
    while (this.pos < this.src.length) this.step();
    this.endCommand(false);
    if (this.hereDocs.length > 0) this.result.complete = false;
    return this.result;
  }

  /** Reads plain text in which only substitutions are live, such as a here-document. */
  readText(): ParsedShell {
    while (this.pos < this.src.length) this.stepText();
    this.endCommand(false);
    return this.result;
  }

  private step(): void {
    const ch = this.src[this.pos];
    const next = this.src[this.pos + 1];
    if (ch === " " || ch === "\t") {
      this.endWord();
      this.pos++;
    } else if (ch === "\n") {
      this.endCommand(false);
      this.pos++;
      this.readHereDocs();
    } else if (ch === "\\") {
      if (next === undefined) this.result.complete = false;
      else if (next !== "\n") this.add(next);
      this.pos += 2;
    } else if (ch === "'") {
      this.add(this.until("'", this.pos + 1), true);
    } else if (ch === '"') {
      this.readDouble();
    } else if (ch === "$" && next === "'") {
      this.readAnsi();
    } else if (ch === "$" && next === '"') {
      this.pos++;
    } else if ((ch === "<" || ch === ">") && next === "(") {
      this.readParens(1);
    } else if (ch === "<" || ch === ">" || (ch === "&" && next === ">")) {
      this.readRedirect();
    } else if (ch === "#" && this.word === null) {
      const end = this.src.indexOf("\n", this.pos);
      this.pos = end === -1 ? this.src.length : end;
    } else if (ch === "|") {
      this.endCommand(next !== "|");
      this.pos += next === "|" || next === "&" ? 2 : 1;
    } else if (ch === ";" || ch === "&" || ch === "(" || ch === ")") {
      this.endCommand(false);
      this.pos++;
    } else {
      this.stepText();
    }
  }

  private stepText(): void {
    const ch = this.src[this.pos] ?? "";
    if (ch === "$" && this.src[this.pos + 1] === "(") {
      this.readParens(1);
    } else if (ch === "`") {
      this.readBackticks();
    } else {
      this.add(ch);
      this.pos++;
    }
  }

  private add(text: string, quoted = false): void {
    this.word = (this.word ?? "") + text;
    if (quoted) this.wordQuoted = true;
  }

  private endWord(): void {
    if (this.word === null) return;
    if (this.redirectOp === null) {
      this.current.words.push(this.word);
    } else {
      const redirect: Redirect = { op: this.redirectOp, target: this.word };
      this.current.redirects.push(redirect);
      if (redirect.op === "<<" || redirect.op === "<<-") {
        this.hereDocs.push({ redirect, live: !this.wordQuoted });
      }
    }
    this.word = null;
    this.wordQuoted = false;
    this.redirectOp = null;
  }

  private endCommand(pipesOn: boolean): void {
    this.endWord();
    const { words, redirects, nested, piped } = this.current;
    const empty = words.length + redirects.length + nested.length === 0;
    if (!empty) this.result.commands.push(this.current);
    this.current = { words: [], redirects: [], piped: pipesOn || (empty && piped), nested: [] };
  }

  /** Text up to `quote`, leaving the position after it. */
  private until(quote: string, from: number): string {
    const end = this.src.indexOf(quote, from);
    if (end === -1) this.result.complete = false;
    const stop = end === -1 ? this.src.length : end;
    this.pos = stop + 1;
    return this.src.slice(from, stop);
  }

  private readDouble(): void {
    this.pos++;
    this.add("", true);
    while (this.pos < this.src.length) {
      const ch = this.src[this.pos];
      const next = this.src[this.pos + 1] ?? "";
      if (ch === '"') {
        this.pos++;
        return;
      }
      if (ch === "\\" && '$`"\\\n'.includes(next)) {
        if (next !== "\n") this.add(next);
        this.pos += 2;
      } else {
        this.stepText();
      }
    }
    this.result.complete = false;
  }

  /** `$'…'` can spell any word with escapes, so an escaped one counts as unreadable. */
  private readAnsi(): void {
    const text = this.until("'", this.pos + 2);
    if (text.includes("\\")) this.result.complete = false;
    this.add(text, true);
  }

  private readRedirect(): void {
    REDIRECT.lastIndex = this.pos;
    const op = REDIRECT.exec(this.src)?.[0] ?? ">";
    if (this.word !== null && /^\d+$/.test(this.word)) this.word = null;
    this.endWord();
    this.redirectOp = op;
    this.pos += op.length;
  }

  private readParens(prefix: number): void {
    const open = this.pos + prefix;
    const close = closingParen(this.src, open + 1);
    if (close === -1) this.result.complete = false;
    const end = close === -1 ? this.src.length : close;
    this.nest(this.src.slice(open + 1, end));
    this.add(this.src.slice(this.pos, end + 1));
    this.pos = end + 1;
  }

  private readBackticks(): void {
    let end = this.pos + 1;
    while (end < this.src.length && this.src[end] !== "`") end += this.src[end] === "\\" ? 2 : 1;
    if (end >= this.src.length) this.result.complete = false;
    this.nest(this.src.slice(this.pos + 1, end).replaceAll("\\`", "`"));
    this.add(this.src.slice(this.pos, end + 1));
    this.pos = end + 1;
  }

  private nest(text: string): void {
    this.merge(parseShell(text, this.depth + 1));
  }

  private merge(inner: ParsedShell): void {
    this.current.nested.push(...inner.commands);
    if (!inner.complete) this.result.complete = false;
  }

  private readHereDocs(): void {
    for (const { redirect, live } of this.hereDocs.splice(0)) {
      const body: string[] = [];
      let closed = false;
      while (!closed && this.pos < this.src.length) {
        const end = this.src.indexOf("\n", this.pos);
        const stop = end === -1 ? this.src.length : end;
        const raw = this.src.slice(this.pos, stop);
        const line = redirect.op === "<<-" ? raw.replace(/^\t+/, "") : raw;
        this.pos = stop + 1;
        if (line === redirect.target) closed = true;
        else body.push(`${line}\n`);
      }
      if (!closed) this.result.complete = false;
      redirect.body = body.join("");
      if (!live) continue;
      const inner = new Reader(redirect.body, this.depth + 1).readText();
      const owner = this.result.commands.find((c) => c.redirects.includes(redirect));
      owner?.nested.push(...inner.commands.flatMap((c) => c.nested));
      if (!inner.complete) this.result.complete = false;
    }
  }
}

/** Index of the `)` that closes a group whose content starts at `from`, or -1. */
function closingParen(src: string, from: number): number {
  const stack: Array<"(" | '"'> = ["("];
  for (let i = from; i < src.length; i++) {
    const ch = src[i];
    const inDouble = stack.at(-1) === '"';
    if (ch === "\\") i++;
    else if (ch === '"') {
      if (inDouble) stack.pop();
      else stack.push('"');
    } else if (ch === "'" && !inDouble) {
      const end = src.indexOf("'", i + 1);
      if (end === -1) return -1;
      i = end;
    } else if (ch === "(" && (!inDouble || src[i - 1] === "$")) stack.push("(");
    else if (ch === ")" && !inDouble) {
      stack.pop();
      if (stack.length === 0) return i;
    }
  }
  return -1;
}

export function parseShell(text: string, depth = 0): ParsedShell {
  if (depth > MAX_DEPTH) return { commands: [], complete: false };
  const parsed = new Reader(text.slice(0, MAX_SHELL_CHARS), depth).readCommands();
  if (text.length > MAX_SHELL_CHARS) parsed.complete = false;
  return parsed;
}
