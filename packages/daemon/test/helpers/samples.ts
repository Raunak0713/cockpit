// Sample protocol objects for the daemon's tests, and a folder for each test's database.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Approval, Session, TimelineItem } from "@cockpit/protocol";
import { createLogger } from "../../src/util/log.ts";

export function session(id = "s_1", extra: Partial<Session> = {}): Session {
  return {
    id,
    agent: "pi",
    nativeId: `native-${id}`,
    title: "Fruit shop",
    cwd: "/work/fruit",
    status: "idle",
    unread: false,
    createdAt: 1_000,
    updatedAt: 2_000,
    ...extra,
  };
}

export function item(id: string, seq: number, extra: Partial<TimelineItem> = {}): TimelineItem {
  return {
    id,
    sessionId: "s_1",
    seq,
    kind: "assistant_text",
    createdAt: 1_000,
    text: id,
    ...extra,
  };
}

export function approval(id: string, extra: Partial<Approval> = {}): Approval {
  return {
    id,
    sessionId: "s_1",
    agent: "pi",
    createdAt: 1_000,
    kind: "command",
    title: "Run a command",
    command: "ls",
    risk: ["runs_command"],
    status: "pending",
    ...extra,
  };
}

export function quietLog() {
  const log = createLogger({ write: () => undefined });
  return { log, warnings: () => log.recent().map((entry) => entry.message) };
}

/** Folders that `clean` deletes. Call it from `afterAll`. */
export function tempFolders() {
  const folders: string[] = [];
  return {
    make: () => {
      const folder = mkdtempSync(join(tmpdir(), "cockpit-db-"));
      folders.push(folder);
      return folder;
    },
    clean: () => {
      for (const folder of folders) rmSync(folder, { recursive: true, force: true });
    },
  };
}
