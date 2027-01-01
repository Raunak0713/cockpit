// Strict LF JSONL reader/writer. Spec: docs/COCKPIT_PLAN.md 10.1.2 / O.2 U01–U12.
// Splits only on LF (\n), strips optional \r, never splits on U+2028/U+2029.

export interface JsonlIssue {
  kind: "malformed_json" | "line_too_long" | "truncated_final_line";
  line: number;
  excerpt: string;
  message: string;
}

export interface JsonlRecord<T> {
  line: number;
  value: T;
}

export interface JsonlFeedResult<T> {
  records: JsonlRecord<T>[];
  issues: JsonlIssue[];
}

export interface JsonlReaderOptions {
  maxLineLength?: number;
}

export const DEFAULT_MAX_LINE = 16 * 1024 * 1024;

function excerptOf(text: string, max = 80): string {
  return text.length <= max ? text : `${text.slice(0, max)}…`;
}

export class JsonlStreamReader<T = unknown> {
  private readonly maxLineLength: number;
  private readonly decoder = new TextDecoder();
  private buffer = "";
  private lineNumber = 0;
  private skippingTooLong = false;

  constructor(options: JsonlReaderOptions = {}) {
    this.maxLineLength = options.maxLineLength ?? DEFAULT_MAX_LINE;
  }

  feed(chunk: string | Uint8Array): JsonlFeedResult<T> {
    const text = typeof chunk === "string" ? chunk : this.decoder.decode(chunk, { stream: true });
    return this.ingest(text);
  }

  end(): JsonlFeedResult<T> {
    const first = this.ingest(this.decoder.decode());
    const records = [...first.records];
    const issues = [...first.issues];
    if (this.buffer.length > 0) {
      issues.push({
        kind: "truncated_final_line",
        line: this.lineNumber + 1,
        excerpt: excerptOf(this.buffer),
        message: "final line has no LF terminator",
      });
      this.buffer = "";
      this.lineNumber++;
    }
    return { records, issues };
  }

  private ingest(text: string): JsonlFeedResult<T> {
    const records: JsonlRecord<T>[] = [];
    const issues: JsonlIssue[] = [];
    this.buffer += text;

    for (;;) {
      const idx = this.buffer.indexOf("\n");
      if (idx === -1) break;
      let line = this.buffer.slice(0, idx);
      this.buffer = this.buffer.slice(idx + 1);
      this.lineNumber++;
      if (line.endsWith("\r")) line = line.slice(0, -1);

      if (this.skippingTooLong) {
        this.skippingTooLong = false;
        continue;
      }
      if (line.length > this.maxLineLength) {
        issues.push({
          kind: "line_too_long",
          line: this.lineNumber,
          excerpt: excerptOf(line),
          message: `line exceeds ${this.maxLineLength} bytes`,
        });
        continue;
      }
      if (line.length === 0) continue;

      try {
        records.push({ line: this.lineNumber, value: JSON.parse(line) as T });
      } catch (err) {
        issues.push({
          kind: "malformed_json",
          line: this.lineNumber,
          excerpt: excerptOf(line),
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }

    if (!this.skippingTooLong && this.buffer.length > this.maxLineLength) {
      issues.push({
        kind: "line_too_long",
        line: this.lineNumber + 1,
        excerpt: excerptOf(this.buffer),
        message: `line exceeds ${this.maxLineLength} bytes`,
      });
      this.skippingTooLong = true;
      this.buffer = "";
    }

    return { records, issues };
  }
}

export function parseJsonl<T = unknown>(
  text: string,
  options: JsonlReaderOptions = {},
): JsonlFeedResult<T> {
  const reader = new JsonlStreamReader<T>(options);
  const first = reader.feed(text);
  const last = reader.end();
  return {
    records: [...first.records, ...last.records],
    issues: [...first.issues, ...last.issues],
  };
}

export function encodeJsonlLine(value: unknown): string {
  const json = JSON.stringify(value);
  if (json === undefined) {
    throw new TypeError("value is not JSON-serializable");
  }
  return `${json}\n`;
}

export function encodeJsonlLines(values: unknown[]): string {
  let out = "";
  for (const value of values) out += encodeJsonlLine(value);
  return out;
}

export type JsonlSink = (line: string) => void | Promise<void>;

export class JsonlWriter {
  private chain: Promise<void> = Promise.resolve();

  constructor(private readonly sink: JsonlSink) {}

  write(value: unknown): Promise<void> {
    const line = encodeJsonlLine(value);
    const next = this.chain.then(() => this.sink(line));
    this.chain = next;
    return next;
  }

  flush(): Promise<void> {
    return this.chain;
  }
}
