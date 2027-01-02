// Remembers which programs we started, so that none outlives a crash of the daemon. Spec: PLAN.md M1-08.
import { isRecord } from "@cockpit/protocol";
import type { Store } from "./store.ts";
import type { Logger } from "./util/log.ts";
import { findAgain, inspectProcess, type ProcessInfo } from "./util/proc.ts";

const KEY = "children";
/** How long a leftover may take to end by itself. */
export const LEFTOVER_MS = 2_000;
const CHECK_MS = 20;

export function isProcessInfo(value: unknown): value is ProcessInfo {
  if (!isRecord(value)) return false;
  const { pid, startedAt, program } = value;
  // 0 and negative numbers would stop whole groups of programs.
  const isPid = Number.isSafeInteger(pid) && Number(pid) > 1;
  return isPid && Number.isSafeInteger(startedAt) && typeof program === "string";
}

/** All three must match, or we could stop a program that is not ours. */
const isSame = (known: ProcessInfo): boolean => findAgain(known)?.program === known.program;

export class Children {
  private readonly store: Store;
  private readonly log: Logger;
  private readonly running = new Map<number, ProcessInfo>();

  constructor(store: Store, log: Logger) {
    this.store = store;
    this.log = log;
  }

  /** Call it again once the program talks: a script may have been handed to another program. */
  add(pid: number): void {
    const info = inspectProcess(pid);
    if (!info) return;
    this.running.set(pid, info);
    this.save();
  }

  remove(pid: number): void {
    if (this.running.delete(pid)) this.save();
  }

  /** For the start of the daemon: ends what an earlier one left behind. */
  async stopLeftovers(): Promise<void> {
    await Promise.all(this.saved().map((info) => this.stop(info)));
    this.save();
  }

  private async stop(info: ProcessInfo): Promise<void> {
    if (!isSame(info)) return;
    const { pid, program } = info;
    this.log.warn("stopping a program that an earlier run left behind", { pid, program });
    signal(pid, "SIGTERM");
    const end = performance.now() + LEFTOVER_MS;
    while (performance.now() < end) {
      if (!isSame(info)) return;
      await Bun.sleep(CHECK_MS);
    }
    if (isSame(info)) signal(pid, "SIGKILL");
  }

  private saved(): ProcessInfo[] {
    try {
      const list: unknown = JSON.parse(this.store.getKv(KEY) ?? "[]");
      return Array.isArray(list) ? list.filter(isProcessInfo) : [];
    } catch {
      this.log.warn("the list of started programs is damaged");
      return [];
    }
  }

  private save(): void {
    try {
      this.store.setKv(KEY, JSON.stringify([...this.running.values()]));
    } catch (error) {
      this.log.error("could not save the list of started programs", { error });
    }
  }
}

function signal(pid: number, name: "SIGTERM" | "SIGKILL"): void {
  try {
    process.kill(pid, name);
  } catch {
    // It ended in the meantime.
  }
}
