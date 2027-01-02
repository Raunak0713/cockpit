import type { TimelineItem } from "@cockpit/protocol";

/** What an agent did between what is said. These lines belong close together. */
export const isStep = ({ kind }: TimelineItem): boolean =>
  kind === "tool_call" || kind === "diff" || kind === "thinking";

/** An edit and what it changed come as two items. Here they become one. */
export function joinEdits(items: TimelineItem[]): TimelineItem[] {
  const joined: TimelineItem[] = [];
  for (const item of items) {
    const [file, ...others] = item.kind === "diff" ? (item.diff?.files ?? []) : [];
    let at = -1;
    if (file && others.length === 0) {
      // Several edits can run at once, so theirs isn't always the one right before.
      for (let n = joined.length - 1; joined[n]?.kind === "tool_call" && at < 0; n--) {
        const { tool, diff } = joined[n] ?? {};
        if (tool?.name === "edit" && !diff && tool.title.endsWith(` ${file.path}`)) at = n;
      }
    }
    const edit = joined[at];
    if (edit) joined[at] = { ...edit, diff: item.diff };
    else joined.push(item);
  }
  return joined;
}
