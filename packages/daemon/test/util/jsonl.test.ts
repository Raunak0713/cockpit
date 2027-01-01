import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import {
  DEFAULT_MAX_LINE,
  encodeJsonlLine,
  encodeJsonlLines,
  JsonlStreamReader,
  JsonlWriter,
  parseJsonl,
} from "../../src/util/jsonl.ts";

describe("jsonl (O.2 U01–U12)", () => {
  test("U01 parses one JSON object per line and ignores trailing newline", () => {
    const { records, issues } = parseJsonl<{ a: number }>('{"a":1}\n{"a":2}\n');
    expect(issues).toEqual([]);
    expect(records.map((r) => r.value)).toEqual([{ a: 1 }, { a: 2 }]);
    expect(records.map((r) => r.line)).toEqual([1, 2]);
  });

  test("U02 handles CRLF by stripping the optional CR", () => {
    const { records, issues } = parseJsonl<{ ok: boolean }>('{"ok":true}\r\n{"ok":false}\r\n');
    expect(issues).toEqual([]);
    expect(records.map((r) => r.value)).toEqual([{ ok: true }, { ok: false }]);
  });

  test("U03/U04 never split on U+2028 or U+2029 inside JSON strings", () => {
    const value = { text: "line\u2028sep and paragraph\u2029sep" };
    const raw = `${JSON.stringify(value)}\n`;
    const { records, issues } = parseJsonl<typeof value>(raw);
    expect(issues).toEqual([]);
    expect(records.length).toBe(1);
    expect(records[0]?.value.text).toBe("line\u2028sep and paragraph\u2029sep");
  });

  test("U05 reassembles multi-chunk writes across arbitrary boundaries", () => {
    const reader = new JsonlStreamReader<{ n: number }>();
    const first = reader.feed('{"n":');
    expect(first.records).toEqual([]);
    const second = reader.feed('1}\n{"n":2');
    expect(second.records.map((r) => r.value)).toEqual([{ n: 1 }]);
    const third = reader.feed("}\n");
    expect(third.records.map((r) => r.value)).toEqual([{ n: 2 }]);
    expect(reader.end()).toEqual({ records: [], issues: [] });
  });

  test("U05b reassembles UTF-8 bytes split mid-multibyte character", () => {
    const bytes = new TextEncoder().encode('{"emoji":"🚀"}\n');
    const reader = new JsonlStreamReader<{ emoji: string }>();
    const split = 11; // inside the 4-byte rocket emoji
    const a = reader.feed(bytes.slice(0, split));
    const b = reader.feed(bytes.slice(split));
    expect(a.issues).toEqual([]);
    expect(b.issues).toEqual([]);
    const values = [...a.records, ...b.records].map((r) => r.value.emoji);
    expect(values).toEqual(["🚀"]);
  });

  test("U06 reports structured error for a malformed JSON line", () => {
    const { records, issues } = parseJsonl('{"a":1}\nnot-json\n{"a":2}\n');
    expect(records.map((r) => r.value)).toEqual([{ a: 1 }, { a: 2 }]);
    expect(issues.length).toBe(1);
    expect(issues[0]?.kind).toBe("malformed_json");
    expect(issues[0]?.line).toBe(2);
    expect(issues[0]?.excerpt).toBe("not-json");
    expect(typeof issues[0]?.message).toBe("string");

    const crlf = parseJsonl("bad-line\r\n");
    expect(crlf.issues[0]?.excerpt).toBe("bad-line");
  });

  test("U07 truncated final line is a structured error on close", () => {
    const reader = new JsonlStreamReader<{ a: number }>();
    expect(reader.feed('{"a":1}\n{"a":').records.map((r) => r.value)).toEqual([{ a: 1 }]);
    const tail = reader.end();
    expect(tail.records).toEqual([]);
    expect(tail.issues.length).toBe(1);
    expect(tail.issues[0]?.kind).toBe("truncated_final_line");
    expect(tail.issues[0]?.line).toBe(2);
    expect(tail.issues[0]?.excerpt).toBe('{"a":');
    expect(tail.issues[0]?.message).toBe("final line has no LF terminator");
    expect(reader.end()).toEqual({ records: [], issues: [] });
  });

  test("U08 enforces the max line length cap with a structured error", () => {
    const reader = new JsonlStreamReader<{ a: number }>({ maxLineLength: 10 });
    const oversizedInOne = reader.feed('{"aaaaaaaaaaaaaaaa":1}\n');
    expect(oversizedInOne.records).toEqual([]);
    expect(oversizedInOne.issues[0]?.kind).toBe("line_too_long");
    expect(oversizedInOne.issues[0]?.line).toBe(1);

    const chunked = new JsonlStreamReader<{ a: number }>({ maxLineLength: 10 });
    const a = chunked.feed("0123456789ABC");
    expect(a.issues[0]?.kind).toBe("line_too_long");
    expect(a.issues[0]?.line).toBe(1);
    const b = chunked.feed('DEF\n{"a":1}\n');
    expect(b.records.map((r) => r.value)).toEqual([{ a: 1 }]);
    expect(b.issues).toEqual([]);
    expect(chunked.end()).toEqual({ records: [], issues: [] });
  });

  test("U08a exact max line length is accepted, one over is rejected", () => {
    const exact = parseJsonl<{ a: number }>('{"a":1234}\n', { maxLineLength: 10 });
    expect(exact.issues).toEqual([]);
    expect(exact.records[0]?.value).toEqual({ a: 1234 });
    const over = parseJsonl('{"a":1234}\n', { maxLineLength: 9 });
    expect(over.records).toEqual([]);
    expect(over.issues[0]?.kind).toBe("line_too_long");
  });

  test("U08b oversized line that never gets a newline is reported once and cleared at end", () => {
    const reader = new JsonlStreamReader({ maxLineLength: 4 });
    const res = reader.feed("abcdefghij");
    expect(res.issues.length).toBe(1);
    expect(res.issues[0]?.kind).toBe("line_too_long");
    expect(reader.end().issues).toEqual([]);
  });

  test("empty lines are ignored", () => {
    const { records, issues } = parseJsonl('{"a":1}\n\n{"a":2}\n');
    expect(issues).toEqual([]);
    expect(records.length).toBe(2);
  });

  test("U09 writes one line per record with LF only and round-trips", () => {
    const values = [{ a: 1 }, { b: "two" }, { c: [1, 2, 3] }];
    const text = encodeJsonlLines(values);
    expect(text.includes("\r")).toBe(false);
    expect(text.split("\n").length).toBe(values.length + 1);
    expect(text.endsWith("\n")).toBe(true);
    expect(parseJsonl(text).records.map((r) => r.value)).toEqual(values);
    expect(() => encodeJsonlLine(undefined)).toThrow(TypeError);
  });

  test("U10 concurrent JsonlWriter writes preserve record integrity in order", async () => {
    const chunks: string[] = [];
    const writer = new JsonlWriter(async (line) => {
      await new Promise((r) => setTimeout(r, 1));
      chunks.push(line);
    });
    await Promise.all(Array.from({ length: 20 }, (_, i) => writer.write({ i })));
    await writer.flush();
    expect(chunks.length).toBe(20);
    const parsed = parseJsonl<{ i: number }>(chunks.join(""));
    expect(parsed.issues).toEqual([]);
    expect(parsed.records.map((r) => r.value.i)).toEqual(Array.from({ length: 20 }, (_, i) => i));
  });

  test("U11 property: random JSON value sequences round-trip identically", () => {
    fc.assert(
      fc.property(fc.array(fc.jsonValue(), { maxLength: 20 }), (values) => {
        const text = encodeJsonlLines(values);
        const { records, issues } = parseJsonl(text);
        expect(issues).toEqual([]);
        // JSON.stringify normalizes values such as -0 to 0; compare against that normalization.
        const normalized = JSON.parse(JSON.stringify(values)) as unknown[];
        expect(records.map((r) => r.value)).toEqual(normalized);
      }),
      { numRuns: 100 },
    );
  });

  test("U12 property: strings with Unicode separators survive round-trip", () => {
    fc.assert(
      fc.property(fc.string({ minLength: 0, maxLength: 200 }), (s) => {
        const value = { text: `${s}\u2028${s}\u2029` };
        const { records, issues } = parseJsonl<typeof value>(encodeJsonlLines([value]));
        expect(issues).toEqual([]);
        expect(records.length).toBe(1);
        expect(records[0]?.value).toEqual(value);
      }),
      { numRuns: 200 },
    );
  });
});

describe("jsonl boundary cases", () => {
  test("default max line length is 16 MiB", () => {
    expect(DEFAULT_MAX_LINE).toBe(16 * 1024 * 1024);
  });

  test("excerpt keeps 80 chars untouched and truncates longer lines with an ellipsis", () => {
    const exactly80 = "x".repeat(80);
    const [keep] = parseJsonl(`${exactly80}\n`).issues;
    expect(keep?.excerpt).toBe(exactly80);
    expect(keep?.excerpt.endsWith("…")).toBe(false);

    const longer = "abcdefghij".repeat(10);
    const [cut] = parseJsonl(`${longer}\n`).issues;
    expect(cut?.excerpt).toBe(`${"abcdefghij".repeat(8)}…`);
    expect(cut?.excerpt.startsWith("a")).toBe(true);
    expect(cut?.excerpt.length).toBe(81);
  });

  test("long oversize lines are also excerpted", () => {
    const reader = new JsonlStreamReader({ maxLineLength: 5 });
    const res = reader.feed('{"long":"abcdefghij"}\n');
    expect(res.issues[0]?.kind).toBe("line_too_long");
    expect(res.issues[0]?.excerpt.length).toBeLessThanOrEqual(81);
  });
});
