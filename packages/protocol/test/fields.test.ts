import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import {
  isAgentHealth,
  isApproval,
  isApprovalMode,
  isApprovalQuestion,
  isApprovalResolution,
  isCreateSessionInput,
  isDaemonEvent,
  isItemPatch,
  isSendMessageInput,
  isSession,
  isSessionPatch,
  isTimelineItem,
  MAX_PROMPT_CHARS,
  MAX_TITLE_CHARS,
} from "../src/guards.ts";

const session = {
  id: "s_1",
  agent: "pi",
  nativeId: "n_1",
  title: "Fix auth",
  cwd: "/tmp/repo",
  status: "idle",
  unread: false,
  createdAt: 1,
  updatedAt: 2,
};
const item = { id: "i_1", sessionId: "s_1", seq: 3, kind: "user_message", createdAt: 4 };
const approval = {
  id: "a_1",
  sessionId: "s_1",
  agent: "claude",
  createdAt: 5,
  kind: "question",
  title: "Which one?",
  risk: [],
  status: "pending",
};
const capabilities = {
  steer: true,
  followUp: true,
  rename: false,
  setModel: true,
  setThinking: false,
  allowAlways: true,
  denyMessage: false,
};

describe("session fields", () => {
  test("accepts a queue and an approval mode, and rejects malformed ones", () => {
    expect(isSession({ ...session, queue: { steering: ["a"], followUp: [] } })).toBe(true);
    expect(isSession({ ...session, queue: { steering: ["a"] } })).toBe(false);
    expect(isSession({ ...session, queue: { steering: [1], followUp: [] } })).toBe(false);
    expect(isSession({ ...session, queue: { steering: [], followUp: "x" } })).toBe(false);
    expect(isSession({ ...session, queue: [] })).toBe(false);
    expect(isSession({ ...session, approvalMode: "ask" })).toBe(true);
    expect(isSession({ ...session, approvalMode: "auto_edits" })).toBe(true);
    expect(isSession({ ...session, approvalMode: "skip_all" })).toBe(false);
    expect(isApprovalMode("auto_edits")).toBe(true);
    expect(isApprovalMode(1)).toBe(false);
  });

  test("still tolerates fields it does not know", () => {
    expect(isSession({ ...session, later: 1 })).toBe(true);
  });
});

describe("isSessionPatch", () => {
  test("accepts any subset of valid fields", () => {
    expect(isSessionPatch({})).toBe(true);
    expect(isSessionPatch({ title: "New", unread: true, updatedAt: 9 })).toBe(true);
    expect(isSessionPatch({ queue: { steering: [], followUp: ["b"] } })).toBe(true);
    expect(isSessionPatch({ later: 1 })).toBe(true);
  });

  test("null clears optional fields only", () => {
    for (const key of ["error", "pendingApprovalId", "lastLine", "queue", "repo", "model"]) {
      expect(isSessionPatch({ [key]: null })).toBe(true);
    }
    for (const key of Object.keys(session)) {
      expect(isSessionPatch({ [key]: null })).toBe(false);
    }
  });

  test("rejects wrong types and non-objects", () => {
    for (const bad of [
      { title: 1 },
      { status: "asleep" },
      { agent: "opencode" },
      { costUsd: "1" },
      { approvalMode: "yolo" },
      { repo: { id: "r" } },
    ]) {
      expect(isSessionPatch(bad)).toBe(false);
    }
    for (const bad of [null, undefined, [], "x", 1]) expect(isSessionPatch(bad)).toBe(false);
  });

  test("session_patch events check the patch contents", () => {
    const event = { seq: 1, type: "session_patch", sessionId: "s_1" };
    expect(isDaemonEvent({ ...event, patch: { error: null } })).toBe(true);
    expect(isDaemonEvent({ ...event, patch: { status: "asleep" } })).toBe(false);
  });
});

describe("item fields", () => {
  test("accepts clientMsgId and rejects a wrong type", () => {
    expect(isTimelineItem({ ...item, clientMsgId: "cm_1" })).toBe(true);
    expect(isTimelineItem({ ...item, clientMsgId: 1 })).toBe(false);
  });

  test("diff contents are checked down to the lines", () => {
    const hunk = {
      oldStart: 1,
      oldLines: 1,
      newStart: 1,
      newLines: 2,
      lines: [
        { type: "ctx", text: "a" },
        { type: "add", text: "b" },
        { type: "del", text: "c" },
      ],
    };
    const file = { path: "a.ts", additions: 1, deletions: 0 };
    const withFile = (f: unknown) => ({ ...item, kind: "diff", diff: { files: [f] } });
    expect(isTimelineItem(withFile(file))).toBe(true);
    expect(isTimelineItem(withFile({ ...file, hunks: [hunk] }))).toBe(true);
    for (const bad of [
      null,
      "a.ts",
      { ...file, path: 1 },
      { ...file, additions: undefined },
      { ...file, deletions: "0" },
      { ...file, hunks: {} },
      { ...file, hunks: [null] },
      { ...file, hunks: [{ ...hunk, oldStart: "1" }] },
      { ...file, hunks: [{ ...hunk, oldLines: null }] },
      { ...file, hunks: [{ ...hunk, newStart: undefined }] },
      { ...file, hunks: [{ ...hunk, newLines: Number.NaN }] },
      { ...file, hunks: [{ ...hunk, lines: "a" }] },
      { ...file, hunks: [{ ...hunk, lines: [null] }] },
      { ...file, hunks: [{ ...hunk, lines: [{ type: "moved", text: "a" }] }] },
      { ...file, hunks: [{ ...hunk, lines: [{ type: "add", text: 1 }] }] },
    ]) {
      expect(isTimelineItem(withFile(bad))).toBe(false);
    }
    const totals = { files: [file], additions: 1, deletions: 0 };
    expect(isTimelineItem({ ...item, diff: totals })).toBe(true);
    expect(isTimelineItem({ ...item, diff: { ...totals, additions: "1" } })).toBe(false);
    expect(isTimelineItem({ ...item, diff: { ...totals, deletions: "0" } })).toBe(false);
  });

  test("isItemPatch checks each field it is given", () => {
    expect(isItemPatch({})).toBe(true);
    expect(isItemPatch({ status: "done", text: "ok", later: 1 })).toBe(true);
    expect(isItemPatch({ status: "weird" })).toBe(false);
    expect(isItemPatch({ text: null })).toBe(false);
    expect(isItemPatch({ kind: "poem" })).toBe(false);
    expect(isItemPatch({ diff: { files: [{ path: 1 }] } })).toBe(false);
    for (const bad of [null, [], "x"]) expect(isItemPatch(bad)).toBe(false);
    const event = { seq: 1, type: "item_update", sessionId: "s_1", itemId: "i_1" };
    expect(isDaemonEvent({ ...event, patch: { text: "a" } })).toBe(true);
    expect(isDaemonEvent({ ...event, patch: { text: 1 } })).toBe(false);
  });
});

describe("agent capabilities", () => {
  test("are optional, and every flag is required when present", () => {
    expect(isAgentHealth({ available: true })).toBe(true);
    expect(isAgentHealth({ available: true, capabilities })).toBe(true);
    expect(isAgentHealth({ available: true, capabilities: {} })).toBe(false);
    expect(isAgentHealth({ available: true, capabilities: "all" })).toBe(false);
    for (const key of Object.keys(capabilities)) {
      const bad = { ...capabilities, [key]: "yes" };
      expect(isAgentHealth({ available: true, capabilities: bad })).toBe(false);
    }
  });
});

describe("approval questions", () => {
  const question = { id: "q_1", question: "Which database?" };

  test("accepts a minimal and a full question", () => {
    expect(isApprovalQuestion(question)).toBe(true);
    expect(
      isApprovalQuestion({
        ...question,
        header: "Storage",
        options: [{ label: "SQLite", description: "Local" }, { label: "Postgres" }],
        multiSelect: false,
        allowOther: true,
        isSecret: false,
      }),
    ).toBe(true);
  });

  test("rejects malformed questions", () => {
    for (const bad of [
      null,
      { question: "x" },
      { ...question, id: "" },
      { ...question, question: 1 },
      { ...question, header: 1 },
      { ...question, options: "a" },
      { ...question, options: [null] },
      { ...question, options: [{ label: 1 }] },
      { ...question, options: [{ label: "a", description: 1 }] },
      { ...question, multiSelect: "no" },
      { ...question, allowOther: 1 },
      { ...question, isSecret: "yes" },
    ]) {
      expect(isApprovalQuestion(bad)).toBe(false);
    }
  });

  test("approvals carry questions, a reason and answers", () => {
    expect(isApproval({ ...approval, questions: [question], reason: "Need a choice" })).toBe(true);
    expect(isApproval({ ...approval, questions: [{}] })).toBe(false);
    expect(isApproval({ ...approval, questions: question })).toBe(false);
    expect(isApproval({ ...approval, reason: 1 })).toBe(false);
    const resolution = { decision: "allow_once", by: "phone", at: 1 };
    expect(isApprovalResolution({ ...resolution, answers: { q_1: ["SQLite"] } })).toBe(true);
    expect(isApprovalResolution({ ...resolution, answers: { q_1: "SQLite" } })).toBe(false);
    expect(isApprovalResolution({ ...resolution, answers: { q_1: [1] } })).toBe(false);
    expect(isApprovalResolution({ ...resolution, answers: [] })).toBe(false);
  });
});

describe("input limits", () => {
  test("create session accepts the new fields and limits prompt and title", () => {
    const input = { agent: "pi", cwd: "/tmp" };
    expect(isCreateSessionInput({ ...input, clientReqId: "r_1", approvalMode: "ask" })).toBe(true);
    expect(isCreateSessionInput({ ...input, clientReqId: 1 })).toBe(false);
    expect(isCreateSessionInput({ ...input, approvalMode: "none" })).toBe(false);
    expect(isCreateSessionInput({ ...input, title: "x".repeat(MAX_TITLE_CHARS) })).toBe(true);
    expect(isCreateSessionInput({ ...input, title: "x".repeat(MAX_TITLE_CHARS + 1) })).toBe(false);
    expect(isCreateSessionInput({ ...input, prompt: "x".repeat(MAX_PROMPT_CHARS) })).toBe(true);
    expect(isCreateSessionInput({ ...input, prompt: "x".repeat(MAX_PROMPT_CHARS + 1) })).toBe(
      false,
    );
  });

  test("send message limits the text", () => {
    const input = { sessionId: "s_1", clientMsgId: "cm_1", disposition: "auto" };
    expect(isSendMessageInput({ ...input, text: "x".repeat(MAX_PROMPT_CHARS) })).toBe(true);
    expect(isSendMessageInput({ ...input, text: "x".repeat(MAX_PROMPT_CHARS + 1) })).toBe(false);
  });

  test("the limits are the ones in the plan", () => {
    expect(MAX_PROMPT_CHARS).toBe(100_000);
    expect(MAX_TITLE_CHARS).toBe(200);
  });
});

test("property: no guard throws on random input", () => {
  const guards = [
    isSession,
    isSessionPatch,
    isTimelineItem,
    isItemPatch,
    isAgentHealth,
    isApproval,
    isApprovalQuestion,
    isApprovalResolution,
    isCreateSessionInput,
    isSendMessageInput,
    isDaemonEvent,
  ];
  fc.assert(
    fc.property(fc.anything(), fc.anything(), (value, inner) => {
      const nested = {
        ...session,
        ...item,
        ...approval,
        type: "item_update",
        patch: { diff: inner, repo: inner, queue: inner },
        diff: { files: [inner] },
        queue: inner,
        questions: [inner],
        capabilities: inner,
        answers: inner,
      };
      for (const guard of guards) {
        expect(typeof guard(value)).toBe("boolean");
        expect(typeof guard(nested)).toBe("boolean");
      }
    }),
    { numRuns: 300 },
  );
});
