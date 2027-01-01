import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import { MAX_SHELL_CHARS, parseShell, type ShellCommand } from "../../src/util/shell.ts";

const words = (text: string) => parseShell(text).commands.map((c) => c.words);
const only = (text: string): ShellCommand => {
  const { commands } = parseShell(text);
  expect(commands.length).toBe(1);
  return commands[0] as ShellCommand;
};

describe("parseShell", () => {
  test("splits at every separator and remembers pipes", () => {
    const text = "a 1; b && c || d | e |& f & g\nh";
    expect(words(text)).toEqual([["a", "1"], ["b"], ["c"], ["d"], ["e"], ["f"], ["g"], ["h"]]);
    expect(parseShell(text).commands.map((c) => c.piped)).toEqual([
      false,
      false,
      false,
      false,
      true,
      true,
      false,
      false,
    ]);
    expect(words("")).toEqual([]);
    expect(words(" ;; ")).toEqual([]);
    expect(words("(a b); { c; }")).toEqual([["a", "b"], ["{", "c"], ["}"]]);
  });

  test("a pipe survives a line break or a subshell", () => {
    expect(parseShell("a |\n b").commands[1]?.piped).toBe(true);
    expect(parseShell("a | (b)").commands[1]?.piped).toBe(true);
    expect(parseShell("(a) | b").commands[1]?.piped).toBe(true);
  });

  test("separators inside quotes are text", () => {
    expect(words(`echo "a; b" 'c && d' e\\;f`)).toEqual([["echo", "a; b", "c && d", "e;f"]]);
    expect(words(`r"m" -r''f x`)).toEqual([["rm", "-rf", "x"]]);
    expect(words(`a "" b`)).toEqual([["a", "", "b"]]);
    expect(words(`a "q\\"r\\$\\x" b`)).toEqual([["a", 'q"r$\\x', "b"]]);
  });

  test("line continuations join and comments are dropped", () => {
    expect(words("rm \\\n -rf x # ; not run\nls a#b")).toEqual([
      ["rm", "-rf", "x"],
      ["ls", "a#b"],
    ]);
    expect(words('a "b\\\nc"')).toEqual([["a", "bc"]]);
  });

  test("redirects are kept apart from the words", () => {
    expect(only("a b > out 2>&1 < in")).toMatchObject({
      words: ["a", "b"],
      redirects: [
        { op: ">", target: "out" },
        { op: ">&", target: "1" },
        { op: "<", target: "in" },
      ],
    });
    expect(only("a>>b").redirects).toEqual([{ op: ">>", target: "b" }]);
    expect(only("a &> b").redirects).toEqual([{ op: "&>", target: "b" }]);
    expect(only("a &>> b").redirects).toEqual([{ op: "&>>", target: "b" }]);
    expect(only("a >| b").redirects).toEqual([{ op: ">|", target: "b" }]);
    expect(only("sh <<< 'x y'").redirects).toEqual([{ op: "<<<", target: "x y" }]);
    expect(only("file2> out").words).toEqual(["file2"]);
  });

  test("substitutions are parsed wherever they hide", () => {
    for (const text of [
      "a $(b c)",
      'a "x $(b c) y"',
      "a `b c`",
      'a "`b c`"',
      "a <(b c)",
      "a >(b c)",
      "a x$(b c)y",
      `a \${v:-$(b c)}`,
      "a > $(b c)",
    ]) {
      const parsed = parseShell(text);
      expect(parsed.complete).toBe(true);
      expect(parsed.commands[0]?.nested.map((c) => c.words)).toEqual([["b", "c"]]);
    }
    expect(only("a $(b $(c))").nested[0]?.nested[0]?.words).toEqual(["c"]);
    expect(only(`a $(b ")" '(' \\) c) d`).words).toEqual(["a", `$(b ")" '(' \\) c)`, "d"]);
    expect(only(`a $(b "$(c ')')") d`).words.length).toBe(3);
    expect(only("a '$(b)'").nested).toEqual([]);
    expect(only("a \\$b").words).toEqual(["a", "$b"]);
  });

  test("here-documents are text, apart from live substitutions", () => {
    const quoted = parseShell("cat > f <<'EOF'\nrm -rf $(x)\nEOF\nls");
    expect(quoted.commands.map((c) => c.words)).toEqual([["cat"], ["ls"]]);
    expect(quoted.commands[0]?.redirects[1]).toEqual({
      op: "<<",
      target: "EOF",
      body: "rm -rf $(x)\n",
    });
    expect(quoted.commands[0]?.nested).toEqual([]);
    const live = parseShell("cat <<EOF\n it's $(x y) `z`\nEOF");
    expect(live.complete).toBe(true);
    expect(live.commands[0]?.nested.map((c) => c.words)).toEqual([["x", "y"], ["z"]]);
    expect(parseShell("sh <<-E\n\ta\n\tE\nb").commands.map((c) => c.words)).toEqual([
      ["sh"],
      ["b"],
    ]);
  });

  test("keeps its place after each kind of group", () => {
    expect(words("a `b`c d")).toEqual([["a", "`b`c", "d"]]);
    expect(words("a $(b)c d")).toEqual([["a", "$(b)c", "d"]]);
    expect(words("a `b \\`c\\`` d")).toEqual([["a", "`b \\`c\\``", "d"]]);
    expect(only("a `b \\`c d\\``").nested[0]?.nested[0]?.words).toEqual(["c", "d"]);
    expect(words("a\tb|c")).toEqual([["a", "b"], ["c"]]);
    expect(words('a "(" $(b "(" "$(c)") d')).toEqual([["a", "(", '$(b "(" "$(c)")', "d"]]);
    expect(words("a $'b' c")).toEqual([["a", "b", "c"]]);
    expect(words("a <<'X' <<Y\n1\nX\n2\nY\nb")).toEqual([["a"], ["b"]]);
    expect(only("a <<X\n1\n2\nX").redirects[0]?.body).toBe("1\n2\n");
  });

  test("a here-document with a broken substitution is not readable", () => {
    expect(parseShell("cat <<X\n$(b\nX\n").complete).toBe(false);
  });

  test("reads exactly up to the size limit", () => {
    expect(parseShell("x".repeat(MAX_SHELL_CHARS)).complete).toBe(true);
  });

  test("says when it could not read everything", () => {
    for (const text of [
      "a 'b",
      'a "b',
      "a $(b",
      "a `b",
      "a \\",
      "cat <<EOF\nx",
      "cat <<EOF",
      "$'\\x72m' -rf x",
      `a ${"$(".repeat(20)}b${")".repeat(20)}`,
      `a ${"x".repeat(MAX_SHELL_CHARS)}`,
    ]) {
      expect(parseShell(text).complete).toBe(false);
    }
    expect(parseShell("a $'plain' $\"b\"")).toMatchObject({
      complete: true,
      commands: [{ words: ["a", "plain", "b"] }],
    });
  });

  test("property: never throws, and quoting a word always round-trips", () => {
    const nasty = fc.string({ unit: fc.constantFrom(..."a '\"\\$()`<>|&;\n#E{}".split("")) });
    fc.assert(
      fc.property(nasty, (text) => {
        expect(() => parseShell(text)).not.toThrow();
        const quoted = `'${text.replaceAll("'", `'\\''`)}'`;
        expect(words(`echo ${quoted}`)).toEqual([["echo", text]]);
      }),
      { numRuns: 1000 },
    );
  });
});
