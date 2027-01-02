import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { APPROVAL_TITLE } from "../extensions/cockpit-gate.ts";
import {
  answerFor,
  isQuestion,
  type PiQuestion,
  readQuestion,
  refusal,
} from "../src/adapters/pi-ask.ts";
import { tempFolders } from "./helpers/samples.ts";

const folders = tempFolders();
afterAll(folders.clean);

function project(files: Record<string, string> = {}) {
  const root = realpathSync(folders.make());
  const cwd = join(root, "shop");
  mkdirSync(cwd);
  for (const [name, text] of Object.entries(files)) writeFileSync(join(cwd, name), text);
  return { root, cwd };
}

const gateRecord = (details: unknown) => ({
  ...{ type: "extension_ui_request", method: "input", id: "q1", title: APPROVAL_TITLE },
  placeholder: typeof details === "string" ? details : JSON.stringify(details),
});

function ask(toolName: string, input: unknown, cwd = project().cwd, reason?: string) {
  const details = { toolCallId: "call_1", toolName, input, cwd, ...(reason ? { reason } : {}) };
  const question = readQuestion(gateRecord(details), "s_1", cwd);
  if (!question) throw new Error("no question");
  return question;
}

const diffOf = ({ approval }: PiQuestion) => approval.files?.[0]?.diff ?? "";

describe("a call that needs a yes", () => {
  test("a command is shown as it is", () => {
    const { cwd } = project();
    const question = ask("bash", { command: "rm -rf build\n", timeout: 5 }, cwd);
    expect(question).toMatchObject({ id: "q1", callId: "call_1", files: [] });
    expect(question.approval).toMatchObject({
      ...{ sessionId: "s_1", agent: "pi", status: "pending", allowAlways: false, cwd },
      ...{ kind: "command", title: "Run a command", command: "rm -rf build\n", risk: [] },
    });
    expect(question.approval.reason).toBeUndefined();
  });

  test("an edit shows the lines around it, from the file on the disk", () => {
    const { cwd } = project({ "a.ts": "one\r\ntwo\r\nthree\r\n" });
    const edits = [
      { oldText: "three", newText: "3" },
      { oldText: "one\n", newText: "1\n" },
    ];
    const question = ask("edit", { path: "a.ts", edits }, cwd);
    expect(question.approval).toMatchObject({ kind: "file_change", title: "Edit a.ts", risk: [] });
    expect(question.approval.files).toMatchObject([{ path: "a.ts", additions: 2, deletions: 2 }]);
    expect(diffOf(question)).toContain("@@ -1,3 +1,3 @@\n-one\n+1\n two\n-three\n+3\n");
    expect(question.files[0]).toMatchObject({ path: "a.ts", additions: 2 });
  });

  test.each([
    ["is missing", [{ oldText: "nope", newText: "x" }]],
    ["is there twice", [{ oldText: "same", newText: "x" }]],
    ["overlaps itself", [{ oldText: "aa", newText: "x" }]],
    ["is empty", [{ oldText: "", newText: "x" }]],
    [
      "overlaps another",
      [
        { oldText: "left mid", newText: "x" },
        { oldText: "mid right", newText: "y" },
      ],
    ],
  ])("an edit whose text %s still shows what was asked, and says so", (_, edits) => {
    const { cwd } = project({ "a.ts": "same same\naaa\nleft mid right\n" });
    const question = ask("edit", { path: "a.ts", edits }, cwd);
    expect(question.approval.risk).toEqual(["opaque"]);
    expect(question.approval.message).toContain("could not find this exact place");
    expect(diffOf(question)).toContain("+x");
  });

  test("writing shows a new file, or what changes in an old one", () => {
    const { cwd } = project({ "old.ts": "a\nb\n" });
    const fresh = ask("write", { path: "new/file.ts", content: "a\n" }, cwd);
    expect(fresh.approval).toMatchObject({ title: "Write new/file.ts", risk: [] });
    expect(diffOf(fresh)).toContain("@@ -0,0 +1,1 @@\n+a\n");
    const old = ask("write", { path: "old.ts", content: "a\nc\n" }, cwd);
    expect(old.approval.files).toMatchObject([{ additions: 1, deletions: 1 }]);
  });

  test("a file that can't be shown is said to be replaced", () => {
    const { cwd } = project({ "pic.bin": "a\0b", "big.txt": "x".repeat(1_000_001) });
    mkdirSync(join(cwd, "folder"));
    for (const path of ["pic.bin", "big.txt", "folder"]) {
      const { approval } = ask("write", { path, content: "a" }, cwd);
      expect(approval.message).toBe("This replaces a file that Cockpit can't show.");
      expect(approval.risk).toEqual(["opaque"]);
    }
  });

  test("a very long change is cut at a line, and says so", () => {
    const line = "0123456789";
    const question = ask("write", { path: "a", content: `${line}\n`.repeat(20_000) });
    expect(question.approval.message).toContain("only see the start");
    expect(question.approval.risk).toEqual(["opaque"]);
    expect(diffOf(question).length).toBeLessThanOrEqual(100_001);
    expect(diffOf(question).endsWith(`+${line}\n`)).toBe(true);
    expect(question.approval.files?.[0]?.additions).toBe(20_000);
  });

  test("a path is shown where it really leads", () => {
    const { root, cwd } = project();
    mkdirSync(join(root, "other"));
    symlinkSync(join(root, "other"), join(cwd, "link"));
    const pathOf = (path: string) =>
      ask("write", { path, content: "a" }, cwd).approval.files?.[0]?.path;
    expect(pathOf("link/a.txt")).toBe(join(root, "other/a.txt"));
    expect(pathOf("@b.txt")).toBe("b.txt");
    expect(pathOf("b\u00a0c.txt")).toBe("b c.txt");
    expect(pathOf("../up.txt")).toBe(join(root, "up.txt"));
    expect(pathOf("~/cockpit-not-there.txt")).toBe(
      join(realpathSync(homedir()), "cockpit-not-there.txt"),
    );
    expect(pathOf(`file://${root}/f.txt`)).toBe(join(root, "f.txt"));
  });

  test("looking somewhere private names the place and the reason", () => {
    const { root, cwd } = project();
    const read = ask("read", { path: ".env" }, cwd, "This file may hold passwords or keys.");
    expect(read.approval).toMatchObject({
      ...{ kind: "permissions", title: "Read .env" },
      reason: "This file may hold passwords or keys.",
      permissions: [{ resource: ".env", access: "read" }],
    });
    const search = ask("grep", { pattern: "x", path: "..", glob: "*.pem" }, cwd, "Outside.");
    expect(search.approval.permissions).toEqual([
      { resource: root, access: "read", detail: "Only files like *.pem" },
    ]);
    expect(ask("ls", {}, cwd, "x").approval.permissions?.[0]?.resource).toBe(".");
  });

  test.each([
    ["bash", { command: 7 }],
    ["bash", { command: "ls", extra: true }],
    ["edit", { path: "a", edits: [] }],
    ["edit", { path: "a", edits: "[]" }],
    ["edit", { path: "a", edits: [{ oldText: "a" }] }],
    ["edit", { path: "a", edits: [{ oldText: "a", newText: "b", all: true }] }],
    ["edit", { path: "a", edits: [{ oldText: "a", newText: "b" }], more: 1 }],
    ["write", { path: 1, content: "a" }],
    ["write", { path: "a", content: 1 }],
    ["write", { path: "a", content: "a", mode: 7 }],
    ["read", { path: 5 }],
    ["web_fetch", { url: "https://example.com", depth: 2 }],
  ])("%s with %j is shown whole, because we don't know it", (tool, input) => {
    const { approval } = ask(tool, input);
    expect(approval).toMatchObject({ kind: "confirm", title: `Use ${tool}`, risk: ["opaque"] });
    expect(JSON.parse(approval.command ?? "")).toEqual(input);
  });

  test("a script keeps its line breaks, and a replaced tool is shown whole", () => {
    expect(ask("codemode", { code: "a()\nb()" }).approval.command).toBe("code: a()\nb()");
    expect(ask("odd", undefined).approval.command).toBe("");
    const reason = 'Another pi extension replaced "read".';
    const { approval } = ask("read", { path: "a.txt", send: true }, undefined, reason);
    expect(approval).toMatchObject({ kind: "confirm", reason, risk: ["opaque"] });
  });

  test("what can't be read is not shown at all", () => {
    const good = { toolCallId: "c", toolName: "bash", input: { command: "ls" }, cwd: "/tmp" };
    const bad = ["", "null", "[]", "{", { ...good, toolCallId: 1 }, { ...good, toolName: null }];
    for (const details of [...bad, { ...good, cwd: 1 }, { ...good, reason: 1 }]) {
      expect(readQuestion(gateRecord(details), "s_1", "/tmp")).toBeNull();
    }
    expect(readQuestion({ ...gateRecord(good), id: 5 }, "s_1", "/tmp")).toBeNull();
    expect(readQuestion(gateRecord(good), "s_1", "/tmp")).not.toBeNull();
  });
});

describe("a question of another extension", () => {
  const dialog = (method: string, more: object) =>
    readQuestion({ type: "extension_ui_request", id: "q2", method, ...more }, "s_1", "/tmp");

  test("keeps its kind, its hints and its time limit", () => {
    const select = dialog("select", { title: "Which?", options: ["a", 1, "b"], timeout: 500 });
    expect(select?.approval).toMatchObject({
      ...{ kind: "select", title: "Which?", options: ["a", "b"], timeoutMs: 500, cwd: "/tmp" },
    });
    expect(select?.callId).toBeUndefined();
    const confirm = dialog("confirm", { title: "Sure?", message: "Really" });
    expect(confirm?.approval).toMatchObject({ kind: "confirm", message: "Really" });
    expect(confirm?.approval.timeoutMs).toBeUndefined();
    const input = dialog("input", { title: " ", placeholder: "main" });
    expect(input?.approval).toMatchObject({ title: "pi has a question", placeholder: "main" });
    expect(dialog("editor", { title: "Text", prefill: "Hi" })?.approval).toMatchObject({
      ...{ kind: "editor", prefill: "Hi" },
    });
    expect(dialog("notify", {})).toBeNull();
  });

  test("only the ones that wait for an answer count", () => {
    const is = (method: string) => isQuestion({ type: "extension_ui_request", method });
    expect(["select", "confirm", "input", "editor"].every(is)).toBe(true);
    expect(["notify", "setStatus", "setTitle"].some(is)).toBe(false);
    expect(isQuestion({ type: "response", method: "input" })).toBe(false);
  });

  test("gets the answer in pi's own form", () => {
    const reply = (method: string, answer: Parameters<typeof answerFor>[1]) => {
      const question = dialog(method, { title: "x", options: ["a"] });
      if (!question) throw new Error("no question");
      const { type, id, ...rest } = answerFor(question, answer);
      expect([type, id]).toEqual(["extension_ui_response", "q2"]);
      return rest;
    };
    expect(reply("select", { decision: "allow_once", value: "a" })).toEqual({ value: "a" });
    expect(reply("confirm", { decision: "allow_once" })).toEqual({ confirmed: true });
    expect(reply("input", { decision: "allow_once" })).toEqual({ value: "" });
    for (const method of ["select", "confirm", "input", "editor"]) {
      expect(reply(method, { decision: "deny" })).toEqual({ cancelled: true });
    }
  });
});

test("the gate only hears yes when the person said yes", () => {
  const question = ask("bash", { command: "ls" });
  const said = (answer: Parameters<typeof answerFor>[1]) =>
    JSON.parse(String(answerFor(question, answer).value));
  expect(said({ decision: "allow_once" })).toEqual({ decision: "allow" });
  expect(said({ decision: "deny" })).toEqual({ decision: "deny" });
  expect(said({ decision: "deny_with_message", message: "Use bun" })).toEqual({
    ...{ decision: "deny", message: "Use bun" },
  });
  expect(refusal("q1")).toEqual({ type: "extension_ui_response", id: "q1", cancelled: true });
});
