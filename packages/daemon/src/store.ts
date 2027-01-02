// The daemon's database. No SQL outside this file and migrations.ts. Spec: PLAN.md 7.7 and M1-02.
import { Database } from "bun:sqlite";
import { chmodSync, closeSync, mkdirSync, openSync } from "node:fs";
import { dirname } from "node:path";
import {
  type AgentKind,
  type Approval,
  type ApprovalResolution,
  type AuditEntry,
  applySessionPatch,
  isApproval,
  isSession,
  isTimelineItem,
  newDaemonId,
  type Rule,
  type Session,
  type SessionPatch,
  type TimelineItem,
} from "@cockpit/protocol";
import { MIGRATIONS, migrate } from "./migrations.ts";
import type { Logger } from "./util/log.ts";

const DAY_MS = 24 * 60 * 60 * 1000;
const KEEP_AUDIT_ROWS = 5_000;
const KEEP_REQUESTS_MS = DAY_MS;
const KEEP_OUTPUT_MS = 30 * DAY_MS;

type Row = Record<string, string | number | null>;

/** Session fields that have a column of their own, apart from the special cases in `toSession`. */
const SESSION_COLUMNS = {
  id: "id",
  agent: "agent",
  nativeId: "native_id",
  title: "title",
  cwd: "cwd",
  status: "status",
  model: "model",
  modelDisplay: "model_display",
  thinking: "thinking",
  contextPct: "context_pct",
  contextTokens: "context_tokens",
  costUsd: "cost_usd",
  lastLine: "last_line",
  error: "error",
  approvalMode: "approval_mode",
  createdAt: "created_at",
  updatedAt: "updated_at",
} as const satisfies Partial<Record<keyof Session, string>>;

/** A phone that was paired. */
export interface Device {
  id: string;
  name: string;
  createdAt: number;
  lastSeenAt?: number;
}

/** What is known about a request that came in before. */
export interface SeenRequest {
  /** `started`: the daemon stopped before it could save the response. */
  state: "started" | "done";
  response?: unknown;
}

export interface StoreOptions {
  /** Null keeps everything in memory, for tests. */
  path: string | null;
  log: Logger;
  migrations?: readonly string[];
}

export class Store {
  /** Made with the database, so a new database means a new ID. */
  readonly daemonId: string;
  private readonly db: Database;
  private readonly log: Logger;

  constructor(options: StoreOptions) {
    const { path } = options;
    this.log = options.log;
    if (path !== null) {
      mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
      // Created by us, so that it is never readable by others, not even for a moment. SQLite gives its
      // helper files the same mode.
      closeSync(openSync(path, "a", 0o600));
      chmodSync(path, 0o600);
    }
    this.db = new Database(path ?? undefined, { strict: true });
    try {
      this.db.run("PRAGMA busy_timeout = 5000");
      this.db.run("PRAGMA journal_mode = WAL");
      this.db.run("PRAGMA synchronous = NORMAL");
      this.db.run("PRAGMA foreign_keys = ON");
      migrate(this.db, path, options.migrations ?? MIGRATIONS);
      this.daemonId = this.getKv("daemon_id") ?? newDaemonId();
      this.setKv("daemon_id", this.daemonId);
    } catch (error) {
      this.db.close();
      throw error;
    }
  }

  close(): void {
    this.db.close();
  }

  /** Runs every write in `work`, or none of them if it throws. */
  transaction<T>(work: () => T): T {
    return this.db.transaction(work)();
  }

  /** Adds a session, or replaces it. A hidden one becomes visible again. */
  upsertSession(session: Session): void {
    const row: Row = {
      repo: session.repo ? JSON.stringify(session.repo) : null,
      queue: session.queue ? JSON.stringify(session.queue) : null,
      unread: session.unread ? 1 : 0,
      hidden: 0,
    };
    for (const [field, column] of Object.entries(SESSION_COLUMNS)) {
      row[column] = session[field as keyof typeof SESSION_COLUMNS] ?? null;
    }
    const names = Object.keys(row);
    this.write(
      `INSERT INTO sessions (${names.join(", ")}) VALUES (${names.map((n) => `$${n}`).join(", ")})
       ON CONFLICT (id) DO UPDATE SET ${names.map((n) => `${n} = excluded.${n}`).join(", ")}`,
      row,
    );
  }

  /** Returns the new session, or null if there is none with this ID. */
  patchSession(id: string, patch: SessionPatch): Session | null {
    const session = this.getSession(id);
    if (!session) return null;
    const next = applySessionPatch(session, patch);
    this.upsertSession(next);
    return next;
  }

  /** Takes a session out of the list. Its history stays. */
  hideSession(id: string): void {
    this.write("UPDATE sessions SET hidden = 1 WHERE id = $id", { id });
  }

  getSession(id: string): Session | null {
    const rows = this.read("SELECT * FROM sessions WHERE id = $id AND hidden = 0", { id });
    return this.sessions(rows)[0] ?? null;
  }

  /** Most recently updated first. */
  listSessions(): Session[] {
    return this.sessions(
      this.read("SELECT * FROM sessions WHERE hidden = 0 ORDER BY updated_at DESC, id", {}),
    );
  }

  getNativeCursor(sessionId: string): string | null {
    const sql = "SELECT native_cursor AS value FROM sessions WHERE id = $sessionId";
    return this.value(sql, { sessionId });
  }

  setNativeCursor(sessionId: string, cursor: string): void {
    this.write("UPDATE sessions SET native_cursor = $cursor WHERE id = $sessionId", {
      cursor,
      sessionId,
    });
  }

  /** Returns false, and changes nothing, if another item already has this native key. */
  upsertItem(item: TimelineItem, nativeKey?: string): boolean {
    const { id, sessionId, seq, createdAt } = item;
    const changes = this.write(
      `INSERT INTO items (id, session_id, seq, created_at, native_key, data)
       VALUES ($id, $sessionId, $seq, $createdAt, $nativeKey, $data)
       ON CONFLICT (id) DO UPDATE SET
         seq = excluded.seq,
         created_at = excluded.created_at,
         native_key = COALESCE(excluded.native_key, native_key),
         data = excluded.data
       ON CONFLICT (session_id, native_key) DO NOTHING`,
      { id, sessionId, seq, createdAt, nativeKey: nativeKey ?? null, data: JSON.stringify(item) },
    );
    return changes > 0;
  }

  getItem(id: string): TimelineItem | null {
    return this.items(this.read("SELECT id, data FROM items WHERE id = $id", { id }))[0] ?? null;
  }

  /** Items that an agent never finished, oldest first. */
  streamingItems(sessionId: string): TimelineItem[] {
    // CASE, because SQLite may otherwise look inside broken JSON, and fail.
    const rows = this.read(
      `SELECT id, data FROM items WHERE session_id = $sessionId
         AND CASE WHEN json_valid(data) THEN json_extract(data, '$.status') END = 'streaming'
       ORDER BY seq`,
      { sessionId },
    );
    return this.items(rows);
  }

  /** The newest `limit` items before seq `before`, or the newest of all. Returns oldest first. */
  listItems(
    sessionId: string,
    before: number | null,
    limit: number,
  ): { items: TimelineItem[]; hasMore: boolean } {
    const items: TimelineItem[] = [];
    let end = before ?? Number.MAX_SAFE_INTEGER;
    for (;;) {
      const wanted = limit - items.length;
      const rows = this.read(
        `SELECT id, seq, data FROM items WHERE session_id = $sessionId AND seq < $end
         ORDER BY seq DESC LIMIT $count`,
        { sessionId, end, count: wanted + 1 },
      );
      const page = rows.slice(0, wanted);
      items.push(...this.items(page));
      const hasMore = rows.length > wanted;
      // Broken rows leave a page short. Fill it up, or the phone could stop loading too early.
      if (!hasMore || items.length === limit) return { items: items.reverse(), hasMore };
      end = Number(page.at(-1)?.seq);
    }
  }

  insertApproval(approval: Approval): void {
    const { id, sessionId, createdAt, status } = approval;
    this.write(
      `INSERT INTO approvals (id, session_id, created_at, status, data)
       VALUES ($id, $sessionId, $createdAt, $status, $data)`,
      { id, sessionId, createdAt, status, data: JSON.stringify(approval) },
    );
  }

  /** Returns the closed approval, or null if it wasn't pending. Only the first answer counts. */
  closeApproval(
    id: string,
    status: Exclude<Approval["status"], "pending">,
    resolution: ApprovalResolution,
  ): Approval | null {
    const approval = this.getApproval(id);
    if (approval?.status !== "pending") return null;
    const closed: Approval = {
      ...approval,
      status,
      resolution: withoutSecrets(approval, resolution),
    };
    this.write(
      "UPDATE approvals SET status = $status, closed_at = $closedAt, data = $data WHERE id = $id",
      { id, status, closedAt: resolution.at, data: JSON.stringify(closed) },
    );
    return closed;
  }

  getApproval(id: string): Approval | null {
    const rows = this.read("SELECT id, data FROM approvals WHERE id = $id", { id });
    return this.approvals(rows)[0] ?? null;
  }

  /** Oldest first. */
  pendingApprovals(): Approval[] {
    return this.approvals(
      this.read(
        `SELECT a.id, a.data FROM approvals a JOIN sessions s ON s.id = a.session_id
         WHERE a.status = 'pending' AND s.hidden = 0 ORDER BY a.created_at, a.rowid`,
        {},
      ),
    );
  }

  addAudit(entry: AuditEntry): void {
    this.write(
      `INSERT INTO audit (at, action, device_id, session_id, approval_id, detail)
       VALUES ($at, $action, $deviceId, $sessionId, $approvalId, $detail)`,
      {
        at: entry.at,
        action: entry.action,
        deviceId: entry.deviceId ?? null,
        sessionId: entry.sessionId ?? null,
        approvalId: entry.approvalId ?? null,
        detail: entry.detail ?? null,
      },
    );
  }

  /** The same rule twice is kept once. */
  addRule({ id, agent, cwd, command, createdAt }: Rule, deviceId: string): void {
    this.write(
      `INSERT INTO rules (id, agent, repo_path, tool, match, created_at, device_id)
       SELECT $id, $agent, $cwd, 'command', $command, $createdAt, $deviceId
       WHERE NOT EXISTS (SELECT 1 FROM rules
         WHERE agent = $agent AND repo_path = $cwd AND tool = 'command' AND match = $command)`,
      { id, agent, cwd, command, createdAt, deviceId },
    );
  }

  /** Newest first. */
  listRules(): Rule[] {
    const sql = "SELECT * FROM rules WHERE tool = 'command' ORDER BY created_at DESC, rowid DESC";
    return this.read(sql, {}).map((row) => ({
      ...{ id: String(row.id), agent: row.agent as AgentKind, cwd: String(row.repo_path) },
      ...{ command: String(row.match), createdAt: Number(row.created_at) },
    }));
  }

  /** Returns false if there is no such rule. */
  removeRule(id: string): boolean {
    return this.write("DELETE FROM rules WHERE id = $id", { id }) > 0;
  }

  /** Newest first. */
  listAudit(limit: number): AuditEntry[] {
    const rows = this.read("SELECT * FROM audit ORDER BY id DESC LIMIT $limit", { limit });
    return rows.map((row) => {
      const entry: AuditEntry = { at: Number(row.at), action: String(row.action) };
      if (row.device_id !== null) entry.deviceId = String(row.device_id);
      if (row.session_id !== null) entry.sessionId = String(row.session_id);
      if (row.approval_id !== null) entry.approvalId = String(row.approval_id);
      if (row.detail !== null) entry.detail = String(row.detail);
      return entry;
    });
  }

  getKv(key: string): string | null {
    return this.value("SELECT value FROM kv WHERE key = $key", { key });
  }

  setKv(key: string, value: string): void {
    this.write(
      `INSERT INTO kv (key, value) VALUES ($key, $value)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
      { key, value },
    );
  }

  /** Returns null the first time it sees a key, and what is known about it after that. */
  rememberRequest(key: string, now: number): SeenRequest | null {
    const added = this.write(
      `INSERT INTO requests (key, created_at, state) VALUES ($key, $now, 'started')
       ON CONFLICT (key) DO NOTHING`,
      { key, now },
    );
    if (added > 0) return null;
    const row = this.read("SELECT state, response FROM requests WHERE key = $key", { key })[0];
    if (row?.state !== "done") return { state: "started" };
    return { state: "done", response: this.parse("requests", key, row.response) };
  }

  finishRequest(key: string, response: unknown): void {
    this.write("UPDATE requests SET state = 'done', response = $response WHERE key = $key", {
      key,
      response: JSON.stringify(response ?? null),
    });
  }

  /** For a request that did nothing, so that it may be tried again. */
  forgetRequest(key: string): void {
    this.write("DELETE FROM requests WHERE key = $key", { key });
  }

  addDevice(device: Device, tokenHash: string): void {
    const { id, name, createdAt } = device;
    this.write(
      `INSERT INTO devices (id, name, token_hash, created_at)
       VALUES ($id, $name, $tokenHash, $createdAt)`,
      { id, name, tokenHash, createdAt },
    );
  }

  /** Also finds a device that was removed. */
  getDevice(id: string): { device: Device; tokenHash: string; revoked: boolean } | null {
    const row = this.read("SELECT * FROM devices WHERE id = $id", { id })[0];
    if (!row) return null;
    return {
      device: toDevice(row),
      tokenHash: String(row.token_hash),
      revoked: row.revoked_at !== null,
    };
  }

  /** Those that can log in. The one that was paired last comes first. */
  listDevices(): Device[] {
    const sql = `SELECT id, name, created_at, last_seen_at FROM devices
                 WHERE revoked_at IS NULL ORDER BY created_at DESC, rowid DESC`;
    return this.read(sql, {}).map(toDevice);
  }

  touchDevice(id: string, now: number): void {
    this.write("UPDATE devices SET last_seen_at = $now WHERE id = $id", { id, now });
  }

  /** Its token stops working. Returns false if there is no such device, or it was removed before. */
  revokeDevice(id: string, now: number): boolean {
    const sql = "UPDATE devices SET revoked_at = $now WHERE id = $id AND revoked_at IS NULL";
    return this.write(sql, { id, now }) > 0;
  }

  /** Run at start and then once a day. */
  cleanUp(now: number): void {
    this.transaction(() => {
      this.write("DELETE FROM requests WHERE created_at < $limit", {
        limit: now - KEEP_REQUESTS_MS,
      });
      this.write("DELETE FROM pairings WHERE used_at IS NOT NULL OR expires_at < $now", { now });
      this.write("DELETE FROM audit WHERE id <= (SELECT MAX(id) FROM audit) - $keep", {
        keep: KEEP_AUDIT_ROWS,
      });
      // CASE, because SQLite may otherwise look inside broken JSON, and fail.
      this.write(
        `UPDATE items SET data = json_set(json_remove(data, '$.tool.output'), '$.tool.truncated', json('true'))
         WHERE created_at < $limit
           AND CASE WHEN json_valid(data) THEN json_type(data, '$.tool.output') END IS NOT NULL`,
        { limit: now - KEEP_OUTPUT_MS },
      );
    });
  }

  private write(sql: string, values: Row): number {
    return this.db.query(sql).run(values).changes;
  }

  private read(sql: string, values: Row): Row[] {
    return this.db.query(sql).all(values) as Row[];
  }

  private value(sql: string, values: Row): string | null {
    const value = this.read(sql, values)[0]?.value;
    return value === undefined || value === null ? null : String(value);
  }

  private parse(table: string, id: unknown, text: unknown): unknown {
    try {
      return JSON.parse(String(text));
    } catch {
      this.log.warn("skipped broken JSON in the database", { table, id });
      return undefined;
    }
  }

  /** Reads the JSON column of each row. Leaves out the ones that can't be used. */
  private decode<T>(table: string, rows: Row[], isValid: (value: unknown) => value is T): T[] {
    return rows.flatMap((row) => {
      const value = this.parse(table, row.id, row.data);
      if (value === undefined) return [];
      if (isValid(value)) return [value];
      this.log.warn("skipped an unusable row in the database", { table, id: row.id });
      return [];
    });
  }

  private items(rows: Row[]): TimelineItem[] {
    return this.decode("items", rows, isTimelineItem);
  }

  private approvals(rows: Row[]): Approval[] {
    return this.decode("approvals", rows, isApproval);
  }

  private sessions(rows: Row[]): Session[] {
    return rows.flatMap((row) => {
      const session: Record<string, unknown> = { unread: row.unread === 1 };
      for (const [field, column] of Object.entries(SESSION_COLUMNS)) {
        if (row[column] !== null) session[field] = row[column];
      }
      // A broken extra is left out. The session itself is still worth showing.
      for (const extra of ["repo", "queue"]) {
        const value = row[extra] === null ? undefined : this.parse("sessions", row.id, row[extra]);
        if (value !== undefined) session[extra] = value;
      }
      if (isSession(session)) return [session];
      this.log.warn("skipped an unusable row in the database", { table: "sessions", id: row.id });
      return [];
    });
  }
}

/** The answer to a secret question goes to the agent and nowhere else. */
function toDevice(row: Row): Device {
  const { id, name, created_at, last_seen_at } = row;
  const seen = last_seen_at == null ? {} : { lastSeenAt: Number(last_seen_at) };
  return { id: String(id), name: String(name), createdAt: Number(created_at), ...seen };
}

function withoutSecrets(approval: Approval, resolution: ApprovalResolution): ApprovalResolution {
  const secret = new Set(approval.questions?.filter((q) => q.isSecret).map((q) => q.id));
  if (!resolution.answers || secret.size === 0) return resolution;
  const answers = Object.entries(resolution.answers).filter(([id]) => !secret.has(id));
  return { ...resolution, answers: Object.fromEntries(answers) };
}
