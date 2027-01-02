// Database schema, as numbered steps. Spec: PLAN.md 7.7. Never edit a step that has shipped: add one.
import type { Database } from "bun:sqlite";
import { chmodSync, rmSync } from "node:fs";

/** Step 1 takes an empty database to version 1, and so on. */
export const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    agent TEXT NOT NULL CHECK (agent IN ('pi', 'codex', 'claude')),
    native_id TEXT NOT NULL,
    title TEXT NOT NULL,
    repo TEXT,                          -- JSON Repo
    cwd TEXT NOT NULL,
    status TEXT NOT NULL,
    model TEXT,
    model_display TEXT,
    thinking TEXT,
    context_pct REAL,
    context_tokens INTEGER,
    cost_usd REAL,
    last_line TEXT,
    unread INTEGER NOT NULL,
    error TEXT,
    queue TEXT,                         -- JSON
    approval_mode TEXT,
    native_cursor TEXT,                 -- the last agent entry seen
    hidden INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  -- A new session has no native id until its agent has started.
  CREATE UNIQUE INDEX sessions_native ON sessions (agent, native_id) WHERE native_id <> '';

  CREATE TABLE items (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES sessions (id) ON DELETE CASCADE,
    seq INTEGER NOT NULL,               -- the daemon's seq when the item started
    created_at INTEGER NOT NULL,
    native_key TEXT,                    -- the agent's own name for it, so importing twice adds nothing
    data TEXT NOT NULL                  -- JSON TimelineItem
  );
  CREATE INDEX items_page ON items (session_id, seq);
  CREATE UNIQUE INDEX items_native ON items (session_id, native_key);

  CREATE TABLE approvals (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES sessions (id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'resolved', 'expired', 'cancelled')),
    closed_at INTEGER,
    data TEXT NOT NULL                  -- JSON Approval
  );
  CREATE INDEX approvals_open ON approvals (status, created_at);

  CREATE TABLE devices (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    token_hash TEXT NOT NULL,
    push_token TEXT,
    platform TEXT,
    created_at INTEGER NOT NULL,
    last_seen_at INTEGER,
    revoked_at INTEGER
  );

  CREATE TABLE pairings (
    id TEXT PRIMARY KEY,
    secret_hash TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    used_at INTEGER,
    attempts INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE rules (
    id TEXT PRIMARY KEY,
    agent TEXT NOT NULL,
    repo_path TEXT NOT NULL,
    tool TEXT NOT NULL,
    match TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    device_id TEXT
  );

  CREATE TABLE audit (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at INTEGER NOT NULL,
    action TEXT NOT NULL,
    device_id TEXT,
    session_id TEXT,
    approval_id TEXT,
    detail TEXT
  );

  -- Makes a repeated request safe.
  CREATE TABLE requests (
    key TEXT PRIMARY KEY,
    created_at INTEGER NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('started', 'done')),
    response TEXT
  );

  CREATE TABLE kv (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  `,
];

export function schemaVersion(db: Database): number {
  const row = db.query("PRAGMA user_version").get() as { user_version: number };
  return row.user_version;
}

/**
 * Brings the database up to date. An existing one is copied first, to `<path>.v<old version>`. One in
 * memory has no path, and is always new.
 */
export function migrate(db: Database, path: string | null, steps = MIGRATIONS): void {
  const from = schemaVersion(db);
  if (from > steps.length) {
    throw new Error(
      `The database is version ${from}, but this Cockpit only knows version ${steps.length}. Update Cockpit.`,
    );
  }
  if (from === steps.length) return;
  if (from > 0 && path !== null) {
    const copy = `${path}.v${from}`;
    rmSync(copy, { force: true });
    db.run("VACUUM INTO ?", [copy]);
    chmodSync(copy, 0o600);
  }
  // All or nothing: a failed step leaves the old version in place.
  db.transaction(() => {
    for (const step of steps.slice(from)) db.run(step);
    db.run(`PRAGMA user_version = ${steps.length}`);
  })();
}
