// Makes sure that only one daemon uses a home folder. Spec: PLAN.md M1-08.
import { linkSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { isRecord } from "@cockpit/protocol";
import { findAgain, inspectProcess } from "./util/proc.ts";

export interface LockOwner {
  pid: number;
  startedAt: number;
  /** Missing while the daemon is starting. */
  port?: number;
}

export interface Lock {
  /** Tells the command line tool where to find us. */
  publish: (port: number) => void;
  release: () => void;
}

export class AlreadyRunningError extends Error {
  constructor(pid: number) {
    super(`Cockpit is already running (process ${pid}).`);
    this.name = "AlreadyRunningError";
  }
}

const isWhole = (value: unknown): value is number => Number.isSafeInteger(value);

/** Who holds the lock. Null if nobody does, or the one who did is gone. */
export function readLock(path: string): LockOwner | null {
  let owner: unknown;
  try {
    owner = JSON.parse(readFileSync(path).toString());
  } catch {
    return null;
  }
  if (!isRecord(owner) || !isWhole(owner.pid) || !isWhole(owner.startedAt)) return null;
  const { pid, startedAt, port } = owner;
  const found = { pid, startedAt, ...(isWhole(port) ? { port } : {}) };
  return findAgain(found) ? found : null;
}

/** Throws if another daemon is using this folder. */
export function takeLock(path: string): Lock {
  const self = inspectProcess(process.pid);
  if (!self) throw new Error("Could not look up our own process");
  const owner: LockOwner = { pid: self.pid, startedAt: self.startedAt };
  const draft = `${path}.${process.pid}`;
  const write = (content: LockOwner) =>
    writeFileSync(draft, JSON.stringify(content), { mode: 0o600 });
  const refuseIfTaken = () => {
    const holder = readLock(path);
    if (holder) throw new AlreadyRunningError(holder.pid);
  };

  refuseIfTaken();
  rmSync(path, { force: true });
  write(owner);
  try {
    // Fails if someone else was faster. The file is never there without its content.
    linkSync(draft, path);
  } catch (error) {
    refuseIfTaken();
    throw error;
  } finally {
    unlinkSync(draft);
  }
  return {
    publish: (port) => {
      write({ ...owner, port });
      renameSync(draft, path);
    },
    release: () => rmSync(path, { force: true }),
  };
}
