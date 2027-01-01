import { expect, test } from "bun:test";
import { applySessionPatch, type Session } from "../src/index.ts";

const session: Session = {
  id: "s_1",
  agent: "pi",
  nativeId: "n1",
  title: "Old",
  cwd: "/work",
  status: "error",
  unread: true,
  createdAt: 1,
  updatedAt: 1,
  error: "broke",
};

test("a patch changes fields, null removes them, and the rest stays", () => {
  const { error: _gone, ...rest } = session;
  expect(applySessionPatch(session, { title: "New", unread: false, error: null })).toEqual({
    ...rest,
    title: "New",
    unread: false,
  });
  expect(session.title).toBe("Old");
});

test("a patch can't give a session another id", () => {
  expect(applySessionPatch(session, { id: "s_2" }).id).toBe("s_1");
});
