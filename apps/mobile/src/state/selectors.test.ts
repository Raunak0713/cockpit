import { expect, test } from "bun:test";
import { shallow } from "zustand/shallow";
import { item, session } from "../../../../packages/daemon/test/helpers/samples.ts";
import type { LiveState } from "./live.ts";
import { applyEvent, initialState } from "./reducer.ts";
import { inboxState } from "./selectors.ts";

test("text that streams in doesn't draw the inbox again, and a new title does", () => {
  const first = { ...initialState(), sessions: { s_1: session() } };
  const show = (app: LiveState["app"]) =>
    inboxState({
      ...{
        phase: "paired",
        macName: "My Mac",
        status: "live",
        hasLoaded: true,
        answers,
        app,
        reading: null,
        outbox: [],
        stops: {},
        choices: null,
        modes: {},
        switches: {},
        removals: {},
        rules: null,
        notifications: null,
        starting: null,
      },
    });
  const answers = {};
  const started = applyEvent(first, { seq: 1, type: "item_start", item: item("i_1", 1) });
  const place = { sessionId: "s_1", itemId: "i_1" };
  const text = { channel: "text", delta: "more" } as const;
  const streamed = applyEvent(started, { seq: 2, type: "item_delta", ...place, ...text });
  expect(streamed.itemsBySession).not.toEqual(started.itemsBySession);
  expect(shallow(show(first), show(streamed))).toBe(true);
  const patch = { title: "New" };
  const named = applyEvent(streamed, { seq: 3, type: "session_patch", sessionId: "s_1", patch });
  expect(shallow(show(streamed), show(named))).toBe(false);
});
