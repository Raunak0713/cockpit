// pi RPC protocol capture harness (Spike A).
// Spawns `pi --mode rpc`, drives safe read-only commands and records every stdout line verbatim.
// Re-capture: bun run packages/daemon/scripts/capture-pi.ts --out <file.jsonl>
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export interface CaptureCommand {
  id: string;
  type: string;
  [key: string]: unknown;
}

export interface CapturePiOptions {
  outFile: string;
  piBinary?: string;
  piArgs?: string[];
  commands?: CaptureCommand[];
  timeoutMs?: number;
  cwd?: string;
  env?: Record<string, string>;
}

export interface CapturePiResult {
  outFile: string;
  lines: string[];
  responses: Record<string, Record<string, unknown>>;
}

/** Ordered capture plan: safe commands that do not require an active provider session. */
export function defaultCaptureCommands(): CaptureCommand[] {
  return [
    { id: "1", type: "get_state" },
    { id: "2", type: "get_available_models" },
    { id: "3", type: "get_available_thinking_levels" },
    { id: "4", type: "get_commands" },
    { id: "5", type: "get_session_stats" },
  ];
}

/** Strict LF line splitter (pi framing rule: split only on \n, strip optional \r). */
export function createLineSplitter(): {
  push: (chunk: string) => string[];
  flush: () => string;
} {
  let buffer = "";
  return {
    push(chunk: string): string[] {
      buffer += chunk;
      const out: string[] = [];
      let idx = buffer.indexOf("\n");
      while (idx !== -1) {
        let line = buffer.slice(0, idx);
        if (line.endsWith("\r")) line = line.slice(0, -1);
        out.push(line);
        buffer = buffer.slice(idx + 1);
        idx = buffer.indexOf("\n");
      }
      return out;
    },
    flush(): string {
      const rest = buffer;
      buffer = "";
      return rest;
    },
  };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export async function capturePi(options: CapturePiOptions): Promise<CapturePiResult> {
  const binary = options.piBinary ?? "pi";
  const commands = options.commands ?? defaultCaptureCommands();
  const timeoutMs = options.timeoutMs ?? 10_000;
  const spawnArgs = ["--mode", "rpc", "--no-session", "--offline", ...(options.piArgs ?? [])];

  const proc = Bun.spawn([binary, ...spawnArgs], {
    cwd: options.cwd,
    env: { ...process.env, ...(options.env ?? {}) },
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
  });

  const lines: string[] = [];
  const responses: Record<string, Record<string, unknown>> = {};
  const waiters = new Map<
    string,
    { resolve: (r: Record<string, unknown>) => void; reject: (e: Error) => void }
  >();
  const decoder = new TextDecoder();
  const splitter = createLineSplitter();
  const reader = proc.stdout.getReader();
  let stderrText = "";

  const stderrPump = (async () => {
    try {
      stderrText = await new Response(proc.stderr).text();
    } catch {
      // stream closed
    }
  })();

  const handleLine = (line: string): void => {
    lines.push(line);
    if (line.trim().length === 0) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      return;
    }
    if (!isRecord(parsed)) return;
    if (parsed.type === "response" && typeof parsed.id === "string") {
      responses[parsed.id] = parsed;
      const waiter = waiters.get(parsed.id);
      if (waiter) {
        waiters.delete(parsed.id);
        waiter.resolve(parsed);
      }
    }
  };

  const pump = (async () => {
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        const text = decoder.decode(value, { stream: true });
        for (const line of splitter.push(text)) handleLine(line);
      }
      const tail = splitter.push(decoder.decode());
      for (const line of tail) handleLine(line);
      const rest = splitter.flush();
      if (rest.trim().length > 0) handleLine(rest);
    } catch {
      // stream closed by kill
    }
  })();

  const rejectPending = (reason: string): void => {
    for (const [id, waiter] of waiters) {
      waiters.delete(id);
      waiter.reject(new Error(reason));
    }
  };
  void proc.exited.then(() => {
    rejectPending(
      `pi exited before responding${stderrText ? `: ${stderrText.slice(0, 200)}` : ""}`,
    );
  });

  const waitFor = (id: string): Promise<Record<string, unknown>> => {
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        waiters.delete(id);
        reject(new Error(`pi response timeout after ${timeoutMs}ms for id ${id}`));
      }, timeoutMs);
      waiters.set(id, {
        resolve: (r) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(r);
        },
        reject: (e) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(e);
        },
      });
    });
  };

  try {
    const waits = commands.map((cmd) => waitFor(cmd.id));
    for (const cmd of commands) {
      proc.stdin.write(`${JSON.stringify(cmd)}\n`);
    }
    await proc.stdin.flush();
    await Promise.all(waits);
    proc.stdin.end();
    await Promise.race([pump, new Promise((resolve) => setTimeout(resolve, 50))]);
    mkdirSync(dirname(options.outFile), { recursive: true });
    writeFileSync(options.outFile, `${lines.join("\n")}\n`);
    await stderrPump;
    return { outFile: options.outFile, lines, responses };
  } finally {
    if (proc.exitCode === null) proc.kill();
    try {
      await reader.cancel();
    } catch {
      // already closed
    }
  }
}

function parseArgs(argv: string[]): { out: string; binary: string } {
  let out = "packages/daemon/test/fixtures/pi/basic.jsonl";
  let binary = "pi";
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--out") out = argv[++i] ?? out;
    else if (argv[i] === "--binary") binary = argv[++i] ?? binary;
  }
  return { out, binary };
}

async function main(): Promise<void> {
  const { out, binary } = parseArgs(process.argv.slice(2));
  const result = await capturePi({ outFile: out, piBinary: binary });
  console.log(
    `capture-pi: wrote ${result.lines.length} line(s) from ${binary} to ${result.outFile}`,
  );
  for (const [id, response] of Object.entries(result.responses)) {
    console.log(`  id ${id}: ${response.command ?? "?"} success=${String(response.success)}`);
  }
}

if (import.meta.main) {
  await main();
}
