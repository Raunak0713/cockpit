import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import {
  API_ERROR_STATUS,
  isApiErrorBody,
  isClientFrame,
  isFoldersResponse,
  isInboxSnapshot,
  isItemsPage,
  isModelsResponse,
  isNotificationSettings,
  isPairExchangeRequest,
  isPairExchangeResponse,
  isResolveApprovalInput,
  isRulesResponse,
  isSendMessageResponse,
  isSessionResponse,
  isSetModelRequest,
  isSetModeRequest,
  isSetNotificationsRequest,
  isStopResponse,
  MAX_DEVICE_NAME_CHARS,
} from "../src/api.ts";
import { MAX_PROMPT_CHARS } from "../src/guards.ts";

const health = { available: true };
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
  agent: "pi",
  createdAt: 5,
  kind: "command",
  title: "Run?",
  risk: ["runs_command"],
  status: "pending",
};
const snapshot = {
  daemonId: "d_1",
  seq: 7,
  sessions: [session],
  approvals: [approval],
  agents: { pi: health, codex: health, claude: health },
};

describe("isPairExchangeRequest", () => {
  const deviceName = "My iPhone";

  test("takes the secret or the code, with a name", () => {
    expect(isPairExchangeRequest({ deviceName, token: "t" })).toBe(true);
    expect(isPairExchangeRequest({ deviceName, code: "123456" })).toBe(true);
    expect(isPairExchangeRequest({ deviceName, code: "1", oldToken: "d_1.old" })).toBe(true);
    const longest = "x".repeat(MAX_DEVICE_NAME_CHARS);
    expect(isPairExchangeRequest({ deviceName: longest, code: "1" })).toBe(true);
  });

  test.each([
    null,
    { deviceName },
    { deviceName, token: "" },
    { deviceName, token: 1 },
    { deviceName, code: "" },
    { deviceName, code: 123456 },
    { deviceName, code: "1", token: "t" },
    { deviceName, code: "1", oldToken: "" },
    { deviceName, code: "1", oldToken: 1 },
    { code: "1" },
    { deviceName: 1, code: "1" },
    { deviceName: "  ", code: "1" },
    { deviceName: "x".repeat(MAX_DEVICE_NAME_CHARS + 1), code: "1" },
  ])("refuses %p", (bad) => {
    expect(isPairExchangeRequest(bad)).toBe(false);
  });
});

test("isPairExchangeResponse needs every field", () => {
  const device = { id: "d_1", name: "My iPhone" };
  const daemon = { id: "d_2", name: "Mac", version: "1" };
  const good = { deviceToken: "t", device, daemon };
  expect(isPairExchangeResponse(good)).toBe(true);
  for (const bad of [
    null,
    { device, daemon },
    { ...good, deviceToken: "" },
    { ...good, device: null },
    { ...good, daemon: null },
    { ...good, device: { id: "d_1" } },
    { ...good, daemon: { ...daemon, id: 1 } },
  ]) {
    expect(isPairExchangeResponse(bad)).toBe(false);
  }
});

describe("isResolveApprovalInput", () => {
  test("accepts the four answers a phone can give", () => {
    for (const decision of ["allow_once", "allow_always", "deny", "deny_with_message"]) {
      expect(isResolveApprovalInput({ decision })).toBe(true);
    }
    const full = { decision: "allow_once", message: "m", value: "v", answers: { q: ["a", "b"] } };
    expect(isResolveApprovalInput(full)).toBe(true);
    expect(isResolveApprovalInput({ ...full, later: 1 })).toBe(true);
  });

  test("rejects outcomes only the daemon can set, and malformed input", () => {
    for (const bad of [
      null,
      [],
      {},
      { decision: "cancel" },
      { decision: "expired" },
      { decision: "ALLOW_ONCE" },
      { decision: "deny", message: 1 },
      { decision: "allow_once", value: 1 },
      { decision: "allow_once", answers: { q: "a" } },
      { decision: "allow_once", answers: [] },
    ]) {
      expect(isResolveApprovalInput(bad)).toBe(false);
    }
  });

  test("limits the size of free text", () => {
    const ok = "x".repeat(MAX_PROMPT_CHARS);
    const long = `${ok}x`;
    expect(isResolveApprovalInput({ decision: "deny", message: ok })).toBe(true);
    expect(isResolveApprovalInput({ decision: "deny", message: long })).toBe(false);
    expect(isResolveApprovalInput({ decision: "allow_once", value: ok })).toBe(true);
    expect(isResolveApprovalInput({ decision: "allow_once", value: long })).toBe(false);
    expect(isResolveApprovalInput({ decision: "allow_once", answers: { q: [ok] } })).toBe(true);
    expect(isResolveApprovalInput({ decision: "allow_once", answers: { q: [long] } })).toBe(false);
  });
});

describe("snapshots", () => {
  test("isInboxSnapshot accepts a full and an empty inbox", () => {
    expect(isInboxSnapshot(snapshot)).toBe(true);
    expect(isInboxSnapshot({ ...snapshot, seq: 0, sessions: [], approvals: [] })).toBe(true);
    expect(isInboxSnapshot({ ...snapshot, later: 1 })).toBe(true);
  });

  test("isInboxSnapshot rejects missing, wrong and closed entries", () => {
    for (const bad of [
      null,
      { ...snapshot, daemonId: "" },
      { ...snapshot, daemonId: undefined },
      { ...snapshot, seq: "7" },
      { ...snapshot, seq: -1 },
      { ...snapshot, seq: 1.5 },
      { ...snapshot, sessions: {} },
      { ...snapshot, sessions: [session, {}] },
      { ...snapshot, approvals: {} },
      { ...snapshot, approvals: [approval, {}] },
      { ...snapshot, approvals: [{ ...approval, status: "resolved" }] },
      { ...snapshot, agents: null },
      { ...snapshot, agents: { pi: health, codex: health } },
    ]) {
      expect(isInboxSnapshot(bad)).toBe(false);
    }
  });

  test("isItemsPage checks seq, items and hasMore", () => {
    const page = { seq: 1, items: [item], hasMore: false };
    expect(isItemsPage(page)).toBe(true);
    expect(isItemsPage({ ...page, items: [], hasMore: true, later: 1 })).toBe(true);
    for (const bad of [
      null,
      { ...page, seq: null },
      { ...page, items: {} },
      { ...page, items: [item, { ...item, id: "" }] },
      { ...page, hasMore: "no" },
      { ...page, hasMore: undefined },
    ]) {
      expect(isItemsPage(bad)).toBe(false);
    }
  });
});

describe("answers to a message and a stop", () => {
  test("isSendMessageResponse takes only the two results we know", () => {
    for (const status of ["sent", "maybe_sent"]) {
      expect(isSendMessageResponse({ status })).toBe(true);
    }
    for (const bad of [null, {}, { status: "lost" }, "sent"]) {
      expect(isSendMessageResponse(bad)).toBe(false);
    }
  });

  test("isSessionResponse takes a whole session", () => {
    expect(isSessionResponse({ session })).toBe(true);
    for (const bad of [null, {}, { session: null }, { session: { ...session, id: 1 } }]) {
      expect(isSessionResponse(bad)).toBe(false);
    }
  });

  test("isFoldersResponse takes folders with or without a branch", () => {
    const folder = { path: "/code/shop", name: "shop" };
    const folders = (...all: unknown[]) => isFoldersResponse({ folders: all });
    expect([folders(), folders(folder, { ...folder, branch: "main" })]).toEqual([true, true]);
    for (const bad of [null, { ...folder, path: "" }, { ...folder, name: 1 }]) {
      expect(folders(folder, bad)).toBe(false);
    }
    expect(folders({ ...folder, branch: 1 })).toBe(false);
    for (const bad of [null, {}, { folders: {} }]) expect(isFoldersResponse(bad)).toBe(false);
  });

  test("isModelsResponse takes models with or without a price", () => {
    const model = { id: "hub/big", name: "Big", provider: "hub", isFree: false, levels: ["low"] };
    const price = { input: 0, output: 1.5 };
    const models = (...all: unknown[]) => isModelsResponse({ models: all });
    expect([models(), models(model, { ...model, price })]).toEqual([true, true]);
    const wrong = [
      ...[
        { id: "" },
        { name: 1 },
        { provider: "" },
        { isFree: 1 },
        { levels: undefined },
        { levels: [1] },
      ],
      ...[{ price: 1 }, { price: { input: 1 } }, { price: { input: -1, output: 1 } }],
      { price: { input: 1, output: "1" } },
    ];
    for (const each of wrong) expect(models(model, { ...model, ...each })).toBe(false);
    expect(models(null)).toBe(false);
    for (const bad of [null, {}, { models: {} }]) expect(isModelsResponse(bad)).toBe(false);
  });

  test("isRulesResponse takes whole rules", () => {
    const rule = { id: "r_1", agent: "pi", cwd: "/code/shop", command: "bun test", createdAt: 1 };
    expect([isRulesResponse({ rules: [] }), isRulesResponse({ rules: [rule] })]).toEqual([
      true,
      true,
    ]);
    for (const bad of [
      { id: "" },
      { agent: "x" },
      { cwd: 1 },
      { command: "" },
      { createdAt: -1 },
    ]) {
      expect(isRulesResponse({ rules: [rule, { ...rule, ...bad }] })).toBe(false);
    }
    for (const bad of [null, {}, { rules: {} }, { rules: [null] }]) {
      expect(isRulesResponse(bad)).toBe(false);
    }
  });

  test("isNotificationSettings takes a switch, a server and a topic", () => {
    const good = { isOn: false, server: "https://ntfy.sh", topic: "t" };
    expect(isNotificationSettings(good)).toBe(true);
    for (const bad of [{ isOn: 1 }, { server: "" }, { topic: undefined }]) {
      expect(isNotificationSettings({ ...good, ...bad })).toBe(false);
    }
    expect(isNotificationSettings(null)).toBe(false);
  });

  test("isSetNotificationsRequest takes a switch and a link to the app, and no other link", () => {
    const links = ["cockpit://", "cockpit:///", "exp://192.0.2.1:8081/--/", "exps://a.example/--/"];
    for (const link of links) expect(isSetNotificationsRequest({ link })).toBe(true);
    expect(isSetNotificationsRequest({ isOn: true })).toBe(true);
    expect(isSetNotificationsRequest({ isOn: false, link: "cockpit://" })).toBe(true);
    const long = (chars: number) => `exp://${"a".repeat(chars - 10)}/--/`;
    expect(isSetNotificationsRequest({ link: long(200) })).toBe(true);
    for (const link of [
      ...["", "https://a.example/", "cockpit://pair", "exp://192.0.2.1:8081/", "exp:///--/"],
      ...[" cockpit://", "exp://a b/--/", "exp://a/--/x", long(201), 1, null],
    ]) {
      expect(isSetNotificationsRequest({ link })).toBe(false);
    }
    for (const bad of [null, {}, { isOn: "yes" }, { isOn: 1, link: "cockpit://" }]) {
      expect(isSetNotificationsRequest(bad)).toBe(false);
    }
  });

  test("isSetModeRequest takes the modes there are", () => {
    for (const approvalMode of ["ask", "auto_edits"]) {
      expect(isSetModeRequest({ approvalMode })).toBe(true);
    }
    for (const bad of [null, {}, { approvalMode: "all" }])
      expect(isSetModeRequest(bad)).toBe(false);
  });

  test("isSetModelRequest takes a model, a level or both", () => {
    for (const good of [{ model: "a/b" }, { thinking: "low" }, { model: "a/b", thinking: "low" }]) {
      expect(isSetModelRequest(good)).toBe(true);
    }
    for (const bad of [null, {}, { model: "" }, { thinking: 1 }, { model: "a/b", thinking: "" }]) {
      expect(isSetModelRequest(bad)).toBe(false);
    }
  });

  test("isStopResponse takes a list of texts", () => {
    expect(isStopResponse({ clearedQueue: [] })).toBe(true);
    expect(isStopResponse({ clearedQueue: ["a", ""] })).toBe(true);
    for (const bad of [null, {}, { clearedQueue: "a" }, { clearedQueue: ["a", 1] }]) {
      expect(isStopResponse(bad)).toBe(false);
    }
  });
});

describe("isClientFrame", () => {
  test("accepts resume, ping and presence", () => {
    expect(isClientFrame({ type: "resume", lastSeq: 0 })).toBe(true);
    expect(isClientFrame({ type: "resume", lastSeq: 42, later: 1 })).toBe(true);
    expect(isClientFrame({ type: "ping" })).toBe(true);
    expect(isClientFrame({ type: "presence", foreground: false })).toBe(true);
    expect(isClientFrame({ type: "presence", foreground: true, sessionId: "s_1" })).toBe(true);
  });

  test("rejects unknown frames and bad fields", () => {
    for (const bad of [
      null,
      "ping",
      {},
      { type: "approve" },
      { type: "resume" },
      { type: "resume", lastSeq: -1 },
      { type: "resume", lastSeq: 1.5 },
      { type: "resume", lastSeq: "1" },
      { type: "presence" },
      { type: "presence", foreground: 1 },
      { type: "presence", foreground: true, sessionId: 1 },
    ]) {
      expect(isClientFrame(bad)).toBe(false);
    }
  });
});

describe("API errors", () => {
  test("each code has the status in the plan", () => {
    expect(API_ERROR_STATUS).toEqual({
      bad_request: 400,
      unauthorized: 401,
      forbidden: 403,
      not_found: 404,
      conflict: 409,
      too_large: 413,
      rate_limited: 429,
      agent_unavailable: 503,
      internal: 500,
    });
  });

  test("isApiErrorBody accepts the standard shape only", () => {
    expect(isApiErrorBody({ error: { code: "conflict", message: "Answered." } })).toBe(true);
    expect(isApiErrorBody({ error: { code: "conflict", message: "", detail: {} } })).toBe(true);
    for (const bad of [
      null,
      {},
      { error: "conflict" },
      { error: { code: "teapot", message: "x" } },
      { error: { code: "toString", message: "x" } },
      { error: { code: 409, message: "x" } },
      { error: { code: "conflict" } },
      { error: { code: "conflict", message: "x", detail: "y" } },
    ]) {
      expect(isApiErrorBody(bad)).toBe(false);
    }
  });
});

test("property: no API guard throws on random input", () => {
  const guards = [
    isResolveApprovalInput,
    isInboxSnapshot,
    isItemsPage,
    isClientFrame,
    isApiErrorBody,
    isSendMessageResponse,
    isStopResponse,
    isFoldersResponse,
    isModelsResponse,
    isSessionResponse,
  ];
  fc.assert(
    fc.property(fc.anything(), fc.anything(), (value, inner) => {
      const nested = {
        ...snapshot,
        decision: "deny",
        answers: inner,
        sessions: [inner],
        items: [inner],
        error: inner,
        type: inner,
      };
      for (const guard of guards) {
        expect(typeof guard(value)).toBe("boolean");
        expect(typeof guard(nested)).toBe("boolean");
      }
    }),
    { numRuns: 300 },
  );
});
