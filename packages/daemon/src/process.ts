// Runs an agent as a child process that speaks JSON lines. Spec: PLAN.md M1-01.
import type { Children } from "./children.ts";
import { JsonlStreamReader, JsonlWriter } from "./util/jsonl.ts";
import type { Logger } from "./util/log.ts";
import { within } from "./util/within.ts";

export interface ProcessExit {
  code: number | null;
  signal: string | null;
}

export interface ProcessOptions {
  /** For the log. */
  name: string;
  /** Program and arguments. Never a shell string. */
  command: [string, ...string[]];
  cwd: string;
  /** The child's whole environment. Nothing is inherited. */
  env: Record<string, string>;
  log: Logger;
  /** Where the child is noted down, in case the daemon crashes. */
  children?: Pick<Children, "add" | "remove">;
  onRecord: (record: unknown) => void;
  /** Called for each unreadable line, with how many came in a row. */
  onBadLines?: (inARow: number) => void;
  /** Called exactly once, after the last record. */
  onExit: (exit: ProcessExit) => void;
  /** How long to wait after closing its input, and then after SIGTERM. */
  closeMs?: number;
  termMs?: number;
}

export interface ManagedProcess {
  readonly pid: number;
  /** Resolves with the same value that `onExit` gets. */
  readonly exited: Promise<ProcessExit>;
  /**
   * Waits while the child's input is full. Fails if the child is closing or gone. A write that was
   * still waiting when the child died may succeed or fail, so only `onExit` tells you it was lost.
   */
  write: (record: unknown) => Promise<void>;
  /** Asks politely first, then insists. Safe to call more than once. */
  close: () => Promise<ProcessExit>;
}

const MAX_STDERR_LINE = 2_000;
/** A grandchild can keep the output open after the child has gone. Don't wait for it for ever. */
const DRAIN_MS = 1_000;

/** Throws if the program can't be started, for example because it isn't installed. */
export function startProcess(options: ProcessOptions): ManagedProcess {
  const log = options.log.child({ process: options.name });
  const child = Bun.spawn(options.command, {
    cwd: options.cwd,
    env: options.env,
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
  });

  const { children } = options;
  children?.add(child.pid);
  let hasTalked = false;
  let lastBad = 0;
  let badInARow = 0;

  const reader = new JsonlStreamReader();
  const deliver = ({ records, issues }: ReturnType<typeof reader.feed>): void => {
    // The text itself is left out, because it could hold anything.
    for (const { kind, line } of issues) {
      log.warn("skipped a bad line from the agent", { kind, line });
      badInARow = line === lastBad + 1 ? badInARow + 1 : 1;
      lastBad = line;
      options.onBadLines?.(badInARow);
    }
    if (!hasTalked && records.length > 0) {
      hasTalked = true;
      children?.add(child.pid);
    }
    for (const { value } of records) {
      try {
        options.onRecord(value);
      } catch (error) {
        log.error("failed to handle a record", { error });
      }
    }
  };

  const readOutput = async (): Promise<void> => {
    for await (const chunk of child.stdout) deliver(reader.feed(chunk));
    deliver(reader.end());
  };

  const readErrors = async (): Promise<void> => {
    const decoder = new TextDecoder();
    let rest = "";
    const print = (line: string): void => {
      if (line.trim() !== "") log.info("stderr", { text: line.slice(0, MAX_STDERR_LINE) });
    };
    for await (const chunk of child.stderr) {
      const lines = (rest + decoder.decode(chunk, { stream: true })).split("\n");
      // Cut here too, so that output without line feeds can't fill the memory.
      rest = (lines.pop() ?? "").slice(0, MAX_STDERR_LINE);
      lines.forEach(print);
    }
    print(rest);
  };

  const output = Promise.all([readOutput(), readErrors()]);
  const exited = (async (): Promise<ProcessExit> => {
    await child.exited;
    children?.remove(child.pid);
    if (!(await within(output, DRAIN_MS))) log.warn("output stayed open after exit");
    const signal = child.signalCode === null ? null : String(child.signalCode);
    const exit = { code: child.exitCode, signal };
    try {
      options.onExit(exit);
    } catch (error) {
      log.error("failed to handle the exit", { error });
    }
    return exit;
  })();

  const gone = child.exited.then(() => {
    throw new Error(`${options.name} is not running`);
  });
  gone.catch(() => undefined);
  const writer = new JsonlWriter(async (line) => {
    child.stdin.write(line);
    await child.stdin.flush();
  });

  const shutDown = async (): Promise<ProcessExit> => {
    try {
      // Not awaited: this waits for a full input to empty, which may never happen.
      Promise.resolve(child.stdin.end()).catch(() => undefined);
    } catch {
      // Already closed.
    }
    if (!(await within(child.exited, options.closeMs ?? 3_000))) {
      log.warn("still running after its input closed, sending SIGTERM");
      child.kill("SIGTERM");
      if (!(await within(child.exited, options.termMs ?? 2_000))) {
        log.warn("still running after SIGTERM, sending SIGKILL");
        child.kill("SIGKILL");
      }
    }
    return exited;
  };
  let closing: Promise<ProcessExit> | undefined;

  return {
    pid: child.pid,
    exited,
    write: async (record) => {
      if (closing || child.exitCode !== null || child.signalCode !== null) {
        throw new Error(`${options.name} is not running`);
      }
      const written = writer.write(record);
      written.catch(() => undefined);
      await Promise.race([written, gone]);
    },
    close: () => {
      closing ??= shutDown();
      return closing;
    },
  };
}
