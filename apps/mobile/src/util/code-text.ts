export interface TextPart {
  text: string;
  isCode: boolean;
  /** Where it begins in the whole text. */
  at: number;
}

/** A block between lines of ```, or a few words between single backticks. */
const CODE = /^```[^\n`]*\n([\s\S]*?)\n?```[ \t]*$|`([^`\n]+)`/gm;

/** Takes the backticks out. One without a partner stays, for example while the text streams in. */
export function splitCode(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let done = 0;
  for (const match of text.matchAll(CODE)) {
    parts.push({ text: text.slice(done, match.index), isCode: false, at: done });
    parts.push({ text: match[1] ?? match[2] ?? "", isCode: true, at: match.index });
    done = match.index + match[0].length;
  }
  parts.push({ text: text.slice(done), isCode: false, at: done });
  return parts.filter((part) => part.text !== "");
}
