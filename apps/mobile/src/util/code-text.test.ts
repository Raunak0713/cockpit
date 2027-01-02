import { expect, test } from "bun:test";
import { splitCode } from "./code-text.ts";

/** Code is shown between angle brackets. */
const read = (text: string) =>
  splitCode(text)
    .map((part) => (part.isCode ? `<${part.text}>` : part.text))
    .join("");

test("regression: backticks around code don't show up in a message", () => {
  expect(read("Updated `hello.txt` to read `Goodbye`.")).toBe(
    "Updated <hello.txt> to read <Goodbye>.",
  );
  expect(read("`a`")).toBe("<a>");
});

test("a block loses its fences and its language", () => {
  expect(read("Run:\n```bash\nls\n\npwd\n```\nDone")).toBe("Run:\n<ls\n\npwd>\nDone");
  expect(read("```\na `b` c\n```")).toBe("<a `b` c>");
});

test("whatever has no partner stays as it is", () => {
  for (const text of ["", "plain", "a ` b", "a `b\nc` d", "```bash\nls", "``"]) {
    expect(read(text)).toBe(text);
  }
});
