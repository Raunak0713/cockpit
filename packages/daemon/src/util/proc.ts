// Tells programs on this Mac apart. A process ID alone is not enough, because it gets used again.
import { basename } from "node:path";

export interface ProcessInfo {
  pid: number;
  /** Epoch ms, in whole seconds. */
  startedAt: number;
  program: string;
}

/** On Linux, the same start time can come out a second apart. */
const START_SLACK_MS = 2_000;
const LINE = /^\s*(\S+)\s+\w{3} (\w{3}\s+\d+ \d\d:\d\d:\d\d \d{4})\s+(\S.*?)\s*$/;

/** Null if there is no such process, or only its exit code is left. */
export function inspectProcess(pid: number): ProcessInfo | null {
  const columns = ["-o", "stat=", "-o", "lstart=", "-o", "comm="];
  const ps = Bun.spawnSync(["ps", ...columns, "-p", String(pid)], {
    env: { PATH: "/bin:/usr/bin", LC_ALL: "C", TZ: "UTC" },
  });
  const [, state, started, program] = LINE.exec(ps.stdout.toString()) ?? [];
  if (!state || !started || !program || state.startsWith("Z")) return null;
  return { pid, startedAt: Date.parse(`${started} UTC`), program: basename(program) };
}

/** Finds that very process again. Null if it is gone, even if a later one has the same ID. */
export function findAgain(known: Omit<ProcessInfo, "program">): ProcessInfo | null {
  const now = inspectProcess(known.pid);
  return now && Math.abs(now.startedAt - known.startedAt) <= START_SLACK_MS ? now : null;
}
