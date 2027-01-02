import { Database } from "bun:sqlite";
import { afterAll, describe, expect, test } from "bun:test";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import type { ApprovalResolution, Session } from "@cockpit/protocol";
import { MIGRATIONS } from "../src/migrations.ts";
import { Store } from "../src/store.ts";
import { approval, item, quietLog, session, tempFolders } from "./helpers/samples.ts";

const folders = tempFolders();
afterAll(folders.clean);

const DAY = 24 * 60 * 60 * 1000;

function open(path = join(folders.make(), "home", "state.db"), migrations = MIGRATIONS) {
  const { log, warnings } = quietLog();
  const store = new Store({ path, log, migrations });
  /** Changes the file behind the store's back. */
  const raw = (sql: string) => {
    const db = new Database(path);
    db.run(sql);
    db.close();
  };
  const count = (table: string) => {
    const db = new Database(path);
    const row = db.query(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number };
    db.close();
    return row.n;
  };
  const reopen = () => {
    store.close();
    return open(path, migrations);
  };
  return { path, store, warnings, raw, count, reopen };
}

function openWithSession() {
  const opened = open();
  opened.store.upsertSession(session());
  return opened;
}

const FULL: Session = session("s_1", {
  repo: { id: "r1", name: "fruit", path: "/work/fruit", branch: "main" },
  unread: true,
  model: "m",
  modelDisplay: "M",
  thinking: "high",
  contextPct: 12.5,
  contextTokens: 900,
  costUsd: 0.25,
  lastLine: "Done.",
  error: "broke",
  queue: { steering: ["a"], followUp: [] },
  approvalMode: "auto_edits",
});

const denied: ApprovalResolution = { decision: "deny", by: "phone", at: 5_000 };

describe("opening", () => {
  test("only you can read the folder and every file in it", () => {
    const { path } = openWithSession();
    const folder = join(path, "..");
    expect(statSync(folder).mode & 0o777).toBe(0o700);
    const files = readdirSync(folder);
    expect(files).toContain("state.db-wal");
    for (const file of files) expect(statSync(join(folder, file)).mode & 0o777).toBe(0o600);
  });

  test("the daemon id stays with the database", () => {
    const first = open();
    const { daemonId } = first.store;
    expect(daemonId).toMatch(/^d_/);
    expect(first.reopen().store.daemonId).toBe(daemonId);
    expect(open().store.daemonId).not.toBe(daemonId);
  });

  test("refuses a database from a newer version", () => {
    const { path, raw } = open();
    raw(`PRAGMA user_version = ${MIGRATIONS.length + 1}`);
    expect(() => open(path)).toThrow("Update Cockpit");
  });
});

describe("sessions", () => {
  test("come back the same after a restart, with and without the optional fields", () => {
    const { store, reopen } = open();
    store.upsertSession(FULL);
    store.upsertSession(session("s_2"));
    const again = reopen().store;
    expect(again.getSession("s_1")).toEqual(FULL);
    expect(again.getSession("s_2")).toEqual(session("s_2"));
    expect(again.getSession("s_3")).toBeNull();
  });

  test("an upsert replaces everything, and a patch only what it names", () => {
    const { store } = open();
    store.upsertSession(FULL);
    const patched = store.patchSession("s_1", { title: "New", error: null });
    const { error: _gone, ...rest } = FULL;
    expect(patched).toEqual({ ...rest, title: "New" });
    expect(store.getSession("s_1")).toEqual({ ...rest, title: "New" });
    store.upsertSession(session());
    expect(store.getSession("s_1")).toEqual(session());
    expect(store.patchSession("s_9", { title: "x" })).toBeNull();
  });

  test("are listed newest first, without the deleted ones", () => {
    const { store } = open();
    for (const [id, updatedAt] of [
      ["s_1", 1],
      ["s_2", 3],
      ["s_3", 2],
    ] as const) {
      store.upsertSession(session(id, { updatedAt }));
    }
    store.deleteSession("s_3");
    expect(store.listSessions().map((s) => s.id)).toEqual(["s_2", "s_1"]);
    expect(store.getSession("s_3")).toBeNull();
    store.upsertSession(session("s_3", { updatedAt: 9 }));
    expect(store.listSessions().map((s) => s.id)).toEqual(["s_3", "s_2", "s_1"]);
  });

  test("a deleted one takes only its own history with it", () => {
    const { store, reopen } = openWithSession();
    store.upsertSession(session("s_2"));
    store.upsertItem(item("i_1", 1));
    store.upsertItem(item("i_2", 2, { sessionId: "s_2" }));
    store.deleteSession("s_1");
    const again = reopen().store;
    expect(again.listSessions().map((s) => s.id)).toEqual(["s_2"]);
    expect(again.getItem("i_1")).toBeNull();
    expect(again.getItem("i_2")).not.toBeNull();
  });

  test("two can wait for a native id, but two can't share one", () => {
    const { store } = open();
    store.upsertSession(session("s_1", { nativeId: "" }));
    store.upsertSession(session("s_2", { nativeId: "" }));
    store.upsertSession(session("s_1", { nativeId: "same" }));
    expect(() => store.upsertSession(session("s_2", { nativeId: "same" }))).toThrow("UNIQUE");
    store.upsertSession(session("s_2", { nativeId: "same", agent: "codex" }));
  });

  test("keep their place in the agent's history through an upsert", () => {
    const { store } = openWithSession();
    expect(store.getNativeCursor("s_1")).toBeNull();
    store.setNativeCursor("s_1", "e7");
    store.upsertSession(FULL);
    expect(store.getNativeCursor("s_1")).toBe("e7");
  });

  test("an unusable row is logged and skipped, and a broken extra is left out", () => {
    const { store, raw, warnings } = open();
    store.upsertSession(FULL);
    store.upsertSession(session("s_2"));
    raw("UPDATE sessions SET repo = '{oops' WHERE id = 's_1'");
    raw("UPDATE sessions SET status = 'dancing' WHERE id = 's_2'");
    const { repo: _broken, ...rest } = FULL;
    expect(store.listSessions()).toEqual([rest]);
    expect(warnings().sort()).toEqual([
      "skipped an unusable row in the database",
      "skipped broken JSON in the database",
    ]);
  });
});

describe("items", () => {
  const ids = (page: { items: Array<{ id: string }> }) => page.items.map((i) => i.id).join("");

  test("come back the same after a restart, and can be replaced", () => {
    const { store, reopen } = openWithSession();
    const tool = { callId: "c", name: "bash", title: "ls", output: "x\u2028y" };
    store.upsertItem(item("a", 1, { kind: "tool_call", tool }));
    store.upsertItem(item("b", 2, { status: "streaming" }));
    store.upsertItem(item("b", 2, { status: "done", text: "all" }));
    const again = reopen().store;
    expect(again.getItem("a")).toEqual(item("a", 1, { kind: "tool_call", tool }));
    expect(again.getItem("b")).toEqual(item("b", 2, { status: "done", text: "all" }));
    expect(again.getItem("c")).toBeNull();
  });

  test("pages end exactly at the edges", () => {
    const { store } = openWithSession();
    expect(store.listItems("s_1", null, 2)).toEqual({ items: [], hasMore: false });
    for (const [i, id] of ["a", "b", "c", "d"].entries()) store.upsertItem(item(id, (i + 1) * 10));
    const page = (before: number | null, limit: number) => {
      const found = store.listItems("s_1", before, limit);
      return `${ids(found)}${found.hasMore ? "+" : ""}`;
    };
    expect(page(null, 2)).toBe("cd+");
    expect(page(30, 2)).toBe("ab");
    expect(page(30, 1)).toBe("b+");
    expect(page(10, 2)).toBe("");
    expect(page(null, 4)).toBe("abcd");
    expect(page(null, 3)).toBe("bcd+");
    expect(store.listItems("s_2", null, 2).items).toEqual([]);
  });

  test("broken rows are logged and skipped without leaving a page short", () => {
    const { store, raw, warnings } = openWithSession();
    for (const [i, id] of ["a", "b", "c", "d"].entries()) store.upsertItem(item(id, i + 1));
    raw("UPDATE items SET data = '{oops' WHERE id = 'd'");
    raw("UPDATE items SET data = '{}' WHERE id = 'c'");
    const page = store.listItems("s_1", null, 2);
    expect(ids(page)).toBe("ab");
    expect(page.hasMore).toBe(false);
    expect(store.listItems("s_1", null, 1).hasMore).toBe(true);
    expect(new Set(warnings())).toEqual(
      new Set(["skipped broken JSON in the database", "skipped an unusable row in the database"]),
    );
  });

  test("the same native key adds nothing the second time", () => {
    const { store } = openWithSession();
    store.upsertSession(session("s_2"));
    expect(store.upsertItem(item("a", 1), "n1")).toBe(true);
    expect(store.upsertItem(item("b", 2), "n1")).toBe(false);
    expect(store.upsertItem(item("a", 1, { text: "new" }))).toBe(true);
    expect(store.upsertItem(item("c", 3), "n1")).toBe(false);
    expect(store.upsertItem(item("d", 4, { sessionId: "s_2" }), "n1")).toBe(true);
    expect(store.listItems("s_1", null, 9).items).toEqual([item("a", 1, { text: "new" })]);
  });

  test("need a session", () => {
    const { store } = open();
    expect(() => store.upsertItem(item("a", 1))).toThrow("FOREIGN KEY");
  });
});

describe("approvals", () => {
  test("wait oldest first, until they are closed or their session is deleted", () => {
    const { store, reopen } = openWithSession();
    store.upsertSession(session("s_2"));
    store.insertApproval(approval("a_2", { createdAt: 2 }));
    store.insertApproval(approval("a_3", { createdAt: 2 }));
    store.insertApproval(approval("a_1", { createdAt: 1 }));
    store.insertApproval(approval("a_4", { sessionId: "s_2" }));
    store.deleteSession("s_2");
    store.closeApproval("a_2", "resolved", denied);
    const again = reopen().store;
    expect(again.pendingApprovals().map((a) => a.id)).toEqual(["a_1", "a_3"]);
    expect(again.getApproval("a_2")).toEqual(
      approval("a_2", { createdAt: 2, status: "resolved", resolution: denied }),
    );
    for (const id of ["a_4", "a_9"]) expect(again.getApproval(id)).toBeNull();
  });

  test("only the first answer counts", () => {
    const { store } = openWithSession();
    store.insertApproval(approval("a_1"));
    expect(store.closeApproval("a_1", "cancelled", denied)?.status).toBe("cancelled");
    expect(store.closeApproval("a_1", "resolved", { ...denied, at: 9 })).toBeNull();
    expect(store.getApproval("a_1")?.resolution).toEqual(denied);
    expect(store.closeApproval("a_9", "resolved", denied)).toBeNull();
  });

  test("the answer to a secret question is never stored", () => {
    const { store, path } = openWithSession();
    const questions = [
      { id: "q1", question: "Name?" },
      { id: "q2", question: "Password?", isSecret: true },
    ];
    store.insertApproval(approval("a_1", { kind: "question", questions }));
    const answers = { q1: ["Ann"], q2: ["hunter2"] };
    const closed = store.closeApproval("a_1", "resolved", {
      decision: "allow_once",
      by: "phone",
      at: 1,
      answers,
    });
    expect(closed?.resolution?.answers).toEqual({ q1: ["Ann"] });
    expect(store.getApproval("a_1")?.resolution?.answers).toEqual({ q1: ["Ann"] });
    store.close();
    const db = new Database(path);
    expect(JSON.stringify(db.query("SELECT * FROM approvals").all())).not.toContain("hunter2");
  });
});

describe("small tables", () => {
  test("kv keeps the latest value", () => {
    const { store, reopen } = open();
    expect(store.getKv("x")).toBeNull();
    store.setKv("x", "1");
    store.setKv("x", "2");
    expect(reopen().store.getKv("x")).toBe("2");
  });

  test("the audit log keeps what it was given, newest first", () => {
    const { store } = open();
    const full = {
      at: 2,
      action: "approval_resolved",
      deviceId: "d_1",
      sessionId: "s_1",
      approvalId: "a_1",
      detail: "ls",
    };
    store.addAudit({ at: 1, action: "started" });
    store.addAudit(full);
    expect(store.listAudit(9)).toEqual([full, { at: 1, action: "started" }]);
    expect(store.listAudit(1)).toEqual([full]);
  });

  test("a repeated request gets what is known about the first one", () => {
    const { store, reopen } = open();
    expect(store.rememberRequest("k", 1)).toBeNull();
    expect(store.rememberRequest("k", 2)).toEqual({ state: "started" });
    store.finishRequest("k", { status: "sent" });
    store.rememberRequest("empty", 1);
    store.finishRequest("empty", undefined);
    const again = reopen().store;
    expect(again.rememberRequest("k", 3)).toEqual({ state: "done", response: { status: "sent" } });
    expect(again.rememberRequest("empty", 3)).toEqual({ state: "done", response: null });
  });
});

describe("devices", () => {
  test("lists those that can log in, the newest first", () => {
    const { store } = open();
    expect(store.listDevices()).toEqual([]);
    for (const [id, createdAt] of Object.entries({ d_1: 3, d_2: 5, d_3: 5, d_4: 4 })) {
      store.addDevice({ id, name: `Phone ${id}`, createdAt }, "hash");
    }
    store.touchDevice("d_1", 7);
    store.revokeDevice("d_4", 8);
    expect(store.listDevices()).toEqual([
      { id: "d_3", name: "Phone d_3", createdAt: 5 },
      { id: "d_2", name: "Phone d_2", createdAt: 5 },
      { id: "d_1", name: "Phone d_1", createdAt: 3, lastSeenAt: 7 },
    ]);
  });

  test("keeps a device, its last visit and its removal", () => {
    const { store, reopen } = open();
    store.addDevice({ id: "d_1", name: "My iPhone", createdAt: 3 }, "hash");
    const device = { id: "d_1", name: "My iPhone", createdAt: 3 };
    expect(store.getDevice("d_1")).toEqual({ device, tokenHash: "hash", revoked: false });
    store.touchDevice("d_1", 7);
    expect(store.revokeDevice("d_1", 8)).toBe(true);
    expect(store.revokeDevice("d_1", 9)).toBe(false);
    expect(store.getDevice("d_2")).toBeNull();
    expect(reopen().store.getDevice("d_1")).toEqual({
      device: { ...device, lastSeenAt: 7 },
      tokenHash: "hash",
      revoked: true,
    });
  });

  test("a forgotten request counts as new", () => {
    const { store } = open();
    store.rememberRequest("k", 1);
    store.rememberRequest("other", 1);
    store.forgetRequest("k");
    expect(store.rememberRequest("k", 2)).toBeNull();
    expect(store.rememberRequest("other", 2)).toEqual({ state: "started" });
  });
});

describe("writing", () => {
  test("a transaction writes everything or nothing", () => {
    const { store } = open();
    expect(
      store.transaction(() => {
        store.setKv("a", "1");
        return 7;
      }),
    ).toBe(7);
    expect(() =>
      store.transaction(() => {
        store.setKv("a", "2");
        throw new Error("stop");
      }),
    ).toThrow("stop");
    expect(store.getKv("a")).toBe("1");
  });

  test("a full disk throws, keeps the old data and can recover", () => {
    // The page limit makes SQLite answer as if the disk were full.
    const path = join(folders.make(), "state.db");
    const { store } = open(path, [...MIGRATIONS, "PRAGMA max_page_count = 60"]);
    store.upsertSession(session());
    const big = item("big", 1, { text: "x".repeat(1_000_000) });
    expect(() => store.upsertItem(big)).toThrow("full");
    expect(store.getItem("big")).toBeNull();
    store.upsertItem(item("small", 2));
    expect(store.getItem("small")).toEqual(item("small", 2));
    expect(store.getSession("s_1")).toEqual(session());
  });
});

describe("cleanUp", () => {
  const now = 100 * DAY;

  test("forgets requests after a day, and pairings once used or expired", () => {
    const { store, raw, count } = open();
    store.rememberRequest("old", now - DAY - 1);
    store.rememberRequest("new", now - DAY);
    const pairing = (id: string, expires: number, used: string) =>
      raw(`INSERT INTO pairings VALUES ('${id}', 's', 'c', ${expires}, ${used}, 0)`);
    pairing("open", now, "NULL");
    pairing("used", now + 1, "5");
    pairing("expired", now - 1, "NULL");
    store.cleanUp(now);
    expect(count("pairings")).toBe(1);
    expect(store.rememberRequest("old", now)).toBeNull();
    expect(store.rememberRequest("new", now)).toEqual({ state: "started" });
  });

  test("keeps the latest 5,000 audit rows", () => {
    const { store } = open();
    store.transaction(() => {
      for (let at = 1; at <= 5_002; at++) store.addAudit({ at, action: "x" });
    });
    store.cleanUp(now);
    const kept = store.listAudit(9_999);
    expect(kept.length).toBe(5_000);
    expect(kept.at(-1)?.at).toBe(3);
  });

  test("drops full tool output after 30 days, but keeps the preview", () => {
    const { store, raw } = openWithSession();
    const tool = { callId: "c", name: "bash", title: "ls", resultPreview: "a…" };
    const call = (id: string, seq: number, createdAt: number) =>
      item(id, seq, { kind: "tool_call", createdAt, tool: { ...tool, output: "a\nb" } });
    const old = now - 30 * DAY - 1;
    store.upsertItem(call("old", 1, old));
    store.upsertItem(call("new", 2, now - 30 * DAY));
    store.upsertItem(item("text", 3, { createdAt: old }));
    store.upsertItem(item("broken", 4, { createdAt: old }));
    raw("UPDATE items SET data = '{oops' WHERE id = 'broken'");
    store.cleanUp(now);
    expect(store.getItem("old")?.tool).toEqual({ ...tool, truncated: true });
    expect(store.getItem("new")).toEqual(call("new", 2, now - 30 * DAY));
    expect(store.getItem("text")).toEqual(item("text", 3, { createdAt: old }));
  });
});

test("finds the items that were never finished, and only those of one session", () => {
  const { store, raw } = openWithSession();
  store.upsertSession(session("s_2"));
  store.upsertItem(item("i_2", 2, { status: "streaming" }));
  store.upsertItem(item("i_1", 1, { status: "streaming" }));
  store.upsertItem(item("done", 3, { status: "done" }));
  store.upsertItem(item("none", 4));
  store.upsertItem(item("broken", 5, { status: "streaming" }));
  store.upsertItem(item("other", 6, { sessionId: "s_2", status: "streaming" }));
  raw("UPDATE items SET data = '{\"status\":' WHERE id = 'broken'");
  expect(store.streamingItems("s_1").map((i) => i.id)).toEqual(["i_1", "i_2"]);
});

test("a database in memory works, and leaves no file", () => {
  const before = readdirSync(".");
  const store = new Store({ path: null, log: quietLog().log });
  store.upsertSession(session());
  expect(store.listSessions().map(({ id }) => id)).toEqual(["s_1"]);
  store.close();
  expect(readdirSync(".")).toEqual(before);
});

test("rules are kept once, newest first, until they are removed", () => {
  const { store, reopen } = open();
  const rule = { id: "r_1", agent: "pi" as const, cwd: "/a", command: "bun test", createdAt: 1 };
  const other = { ...rule, id: "r_2", cwd: "/b", createdAt: 2 };
  store.addRule(rule, "d_1");
  store.addRule({ ...rule, id: "r_9", createdAt: 9 }, "d_1");
  store.addRule(other, "d_1");
  expect(store.listRules()).toEqual([other, rule]);
  expect([store.removeRule("r_2"), store.removeRule("r_2")]).toEqual([true, false]);
  expect(reopen().store.listRules()).toEqual([rule]);
});
