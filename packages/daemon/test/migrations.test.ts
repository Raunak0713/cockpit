import { Database } from "bun:sqlite";
import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { AGENT_KINDS, APPROVAL_STATUSES } from "@cockpit/protocol";
import { MIGRATIONS, migrate, schemaVersion } from "../src/migrations.ts";
import { tempFolders } from "./helpers/samples.ts";

const folders = tempFolders();
afterAll(folders.clean);

const ONE = "CREATE TABLE fruit (name TEXT); INSERT INTO fruit VALUES ('mango')";
const TWO = "ALTER TABLE fruit ADD COLUMN colour TEXT";

function open() {
  const path = join(folders.make(), "state.db");
  const db = new Database(path);
  const fruit = (from = db) => from.query("SELECT * FROM fruit").all();
  return { path, db, fruit };
}

describe("migrate", () => {
  test("a new database gets every table, and no copy is made", () => {
    const { path, db } = open();
    migrate(db, path);
    expect(schemaVersion(db)).toBe(MIGRATIONS.length);
    const tables = db
      .query("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
      .all() as Array<{ name: string }>;
    expect(tables.map((t) => t.name).sort()).toEqual([
      "approvals",
      "audit",
      "devices",
      "items",
      "kv",
      "pairings",
      "requests",
      "rules",
      "sessions",
    ]);
    expect(existsSync(`${path}.v0`)).toBe(false);
  });

  test("the tables take every agent, approval status and request state, and nothing else", () => {
    const { path, db } = open();
    migrate(db, path);
    const session = (agent: string) =>
      db.run(
        `INSERT INTO sessions (id, agent, native_id, title, cwd, status, unread, created_at, updated_at)
         VALUES (?, ?, '', '', '', 'idle', 0, 0, 0)`,
        [agent, agent],
      );
    const approval = (status: string) =>
      db.run("INSERT INTO approvals VALUES (?, 'pi', 0, ?, NULL, '{}')", [status, status]);
    const request = (state: string) =>
      db.run("INSERT INTO requests VALUES (?, 0, ?, NULL)", [state, state]);
    for (const agent of AGENT_KINDS) session(agent);
    for (const status of APPROVAL_STATUSES) approval(status);
    for (const state of ["started", "done"]) request(state);
    for (const add of [session, approval, request]) expect(() => add("other")).toThrow("CHECK");
    db.run("INSERT INTO pairings (id, secret_hash, code_hash, expires_at) VALUES ('p', '', '', 0)");
    expect(db.query("SELECT attempts FROM pairings").get()).toEqual({ attempts: 0 });
  });

  test("an old database is copied, then gets only the new steps", () => {
    const { path, db, fruit } = open();
    migrate(db, path, [ONE]);
    migrate(db, path, [ONE, TWO]);
    expect(schemaVersion(db)).toBe(2);
    expect(fruit()).toEqual([{ name: "mango", colour: null }]);
    const copy = new Database(`${path}.v1`);
    expect(fruit(copy)).toEqual([{ name: "mango" }]);
    expect(schemaVersion(copy)).toBe(1);
    expect(statSync(`${path}.v1`).mode & 0o777).toBe(0o600);
  });

  test("an up to date database is left alone", () => {
    const { path, db } = open();
    migrate(db, path, [ONE]);
    migrate(db, path, [ONE]);
    expect(existsSync(`${path}.v1`)).toBe(false);
  });

  test("a failed step changes nothing, and can be tried again", () => {
    const { path, db, fruit } = open();
    migrate(db, path, [ONE]);
    expect(() => migrate(db, path, [ONE, TWO, "CREATE NONSENSE"])).toThrow();
    expect(schemaVersion(db)).toBe(1);
    expect(fruit()).toEqual([{ name: "mango" }]);
    migrate(db, path, [ONE, TWO]);
    expect(schemaVersion(db)).toBe(2);
  });

  test("refuses a database from a newer Cockpit", () => {
    const { path, db } = open();
    migrate(db, path, [ONE, TWO]);
    expect(() => migrate(db, path, [ONE])).toThrow(
      "The database is version 2, but this Cockpit only knows version 1. Update Cockpit.",
    );
    expect(schemaVersion(db)).toBe(2);
  });
});
