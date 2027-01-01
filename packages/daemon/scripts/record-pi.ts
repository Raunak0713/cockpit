// Records real pi conversations, in both directions, as test fixtures. Spec: PLAN.md M0-07.
//
//   bun run packages/daemon/scripts/record-pi.ts --model <provider/id> [--only text,stop] [--out dir]
//
// Each run uses a throwaway folder and made-up files. The default output folder is ignored by git, so
// read every recording there before you copy it into test/fixtures/pi: that folder is public.
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { hostname, tmpdir, userInfo } from "node:os";
import { join, resolve } from "node:path";
import { PATTERNS_FILE, parsePatterns } from "../../../scripts/scan-private.ts";
import { redactText } from "../../../scripts/scrub-fixtures.ts";
import { createLineSplitter } from "./capture-pi.ts";
import { type PiScenario, SCENARIOS } from "./pi-scenarios.ts";

export type PiRecord = Record<string, unknown>;

/** One line of a recording. `t` is milliseconds since pi started. `in` is what we sent to pi. */
export interface RecordedLine {
  t: number;
  dir: "in" | "out";
  msg: PiRecord;
}

export interface PiTalk {
  /** Sends a command and waits for its response. */
  send: (command: PiRecord) => Promise<PiRecord>;
  /** Writes a record that gets no response, such as an answer to a dialog. */
  write: (record: PiRecord) => void;
  /** The next matching record pi sends, after the last one this returned. */
  waitFor: (what: string, match: (record: PiRecord) => boolean) => Promise<PiRecord>;
}

export interface RecordOptions {
  scenario: PiScenario;
  model: string;
  piBinary?: string;
  timeoutMs?: number;
  env?: Record<string, string>;
  /** More text to remove, such as a provider's name as its error messages spell it. */
  extraWords?: string[];
}

const GATE = resolve(import.meta.dir, "../extensions/cockpit-gate.ts");

// None of your own extensions, skills, prompts or project rules, so none of them get recorded.
const PLAIN_PI = [
  "--mode",
  "rpc",
  "--offline",
  "--approve",
  "--no-extensions",
  "--no-skills",
  "--no-prompt-templates",
  "--no-context-files",
  "--no-themes",
  "--no-mcp",
  "--system-prompt",
  "You are a coding assistant. Use tools when asked. Keep answers very short.",
];

interface Waiter {
  match: (record: PiRecord) => boolean;
  resolve: (record: PiRecord) => void;
}

export async function recordPi(options: RecordOptions): Promise<RecordedLine[]> {
  const { scenario, model } = options;
  const timeoutMs = options.timeoutMs ?? 120_000;
  const root = realpathSync(mkdtempSync(join(tmpdir(), "cockpit-record-")));
  const cwd = join(root, "project");
  for (const [name, text] of Object.entries(scenario.files)) {
    mkdirSync(join(cwd, name, ".."), { recursive: true });
    writeFileSync(join(cwd, name), text);
  }

  const args = [...PLAIN_PI, "--session-dir", join(root, "sessions"), "--model", model];
  if (scenario.gate) args.push("--extension", GATE);
  args.push(...(scenario.piArgs ?? []));
  const env = { ...process.env, ...options.env };
  const proc = Bun.spawn([options.piBinary ?? "pi", ...args], {
    cwd,
    env,
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
  });

  const started = performance.now();
  const lines: RecordedLine[] = [];
  const waiters = new Set<Waiter>();
  const add = (dir: RecordedLine["dir"], msg: PiRecord): void => {
    lines.push({ t: Math.round(performance.now() - started), dir, msg });
  };

  let cursor = 0;
  let nextId = 1;
  const write = (record: PiRecord): void => {
    add("in", record);
    proc.stdin.write(`${JSON.stringify(record)}\n`);
    proc.stdin.flush();
  };
  const until = (what: string, match: Waiter["match"]): Promise<PiRecord> =>
    new Promise((resolvePromise, reject) => {
      const timer = setTimeout(() => {
        waiters.delete(waiter);
        reject(new Error(`${scenario.name}: gave up waiting for ${what}`));
      }, timeoutMs);
      const waiter: Waiter = {
        match,
        resolve: (record) => {
          clearTimeout(timer);
          waiters.delete(waiter);
          resolvePromise(record);
        },
      };
      waiters.add(waiter);
    });
  const talk: PiTalk = {
    write,
    send: (command) => {
      const id = `c${nextId++}`;
      const response = until(
        `the response to ${command.type}`,
        (r) => r.type === "response" && r.id === id,
      );
      write({ id, ...command });
      return response;
    },
    waitFor: async (what, match) => {
      // Look through what already arrived first, so a fast reply is never missed.
      const isNew = (line: RecordedLine, i: number) =>
        i >= cursor && line.dir === "out" && match(line.msg);
      const seen = lines.findIndex(isNew);
      const record = seen === -1 ? await until(what, match) : lines[seen]?.msg;
      cursor = lines.findIndex((line) => line.msg === record) + 1;
      return record ?? {};
    },
  };

  const pump = (async () => {
    const splitter = createLineSplitter();
    const decoder = new TextDecoder();
    for await (const chunk of proc.stdout) {
      for (const line of splitter.push(decoder.decode(chunk, { stream: true }))) {
        if (line.trim() === "") continue;
        const record = JSON.parse(line) as PiRecord;
        add("out", record);
        for (const waiter of [...waiters]) if (waiter.match(record)) waiter.resolve(record);
      }
    }
  })();
  const stderr = new Response(proc.stderr).text();

  try {
    const exitedEarly = proc.exited.then(async (code) => {
      throw new Error(`${scenario.name}: pi exited with code ${code}: ${(await stderr).trim()}`);
    });
    const broken = pump.then(() => exitedEarly);
    await Promise.race([scenario.run(talk), exitedEarly, broken]);
    exitedEarly.catch(() => undefined);
    broken.catch(() => undefined);
    proc.stdin.end();
    // Let pi close by itself, but not for ever.
    const killTimer = setTimeout(() => proc.kill(), 5_000);
    await pump;
    clearTimeout(killTimer);
    return cleanRecording(
      lines,
      privateWords({ root, model, env, extra: options.extraWords ?? [] }),
    );
  } finally {
    proc.kill();
    rmSync(root, { recursive: true, force: true });
  }
}

/** Text that must not be published, and what to put in its place. */
export type PrivateWord = [text: string, placeholder: string];

export function privateWords(from: {
  root: string;
  model: string;
  env: Record<string, string | undefined>;
  extra?: string[];
  user?: string;
  host?: string;
}): PrivateWord[] {
  const words: PrivateWord[] = [[from.root, "<TMP>"]];
  for (const [name, value] of Object.entries(from.env)) {
    if (/KEY|TOKEN|SECRET|PASSWORD/i.test(name) && value) words.push([value, "<TOKEN>"]);
  }
  words.push([from.user ?? userInfo().username, "<USER>"]);
  words.push([from.host ?? hostname(), "<HOST>"]);
  const provider = from.model.split("/")[0] ?? "";
  words.push([provider, "example-provider"]);
  for (const text of from.extra ?? []) words.push([text, "<PRIVATE>"]);
  // A very short word would match inside ordinary text. Longest first, so that no word is cut up by
  // a shorter one inside it.
  return words.filter(([text]) => text.length >= 4).sort((a, b) => b[0].length - a[0].length);
}

/** Removes provider addresses, keys, names and folders. Everything else stays as pi sent it. */
export function cleanRecording(lines: RecordedLine[], words: PrivateWord[]): RecordedLine[] {
  const hosts = new Set<string>();
  const visit = (value: unknown): void => {
    if (typeof value !== "object" || value === null) return;
    for (const [key, child] of Object.entries(value)) {
      if (key === "baseUrl" && typeof child === "string" && URL.canParse(child)) {
        hosts.add(new URL(child).hostname);
      }
      visit(child);
    }
  };
  visit(lines);
  const all: PrivateWord[] = [
    ...[...hosts].map((host): PrivateWord => [host, "provider.example"]),
    ...words,
  ];

  const cleanText = (text: string): string => {
    let out = text;
    for (const [word, placeholder] of all) {
      const literal = word.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
      out = out.replace(new RegExp(literal, "gi"), () => placeholder);
    }
    return redactText(out);
  };
  const clean = (value: unknown, key = ""): unknown => {
    if (typeof value === "string") return cleanText(value);
    if (Array.isArray(value)) return value.map((item) => clean(item));
    if (typeof value !== "object" || value === null) return value;
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => {
        // The parts of the system prompt. Others would hold your skills and project rules.
        const hidden = key === "sections" && k !== "preamble" && k !== "cwd";
        return [k, hidden ? "<REMOVED>" : clean(v, k)];
      }),
    );
  };
  return lines.map((line) => ({ ...line, msg: clean(line.msg) as PiRecord }));
}

export interface RecordArgs {
  model: string;
  out: string;
  only: string[];
  pi: string;
}

export function parseRecordArgs(argv: string[]): RecordArgs {
  const args: RecordArgs = { model: "", out: ".gate/pi-recordings", only: [], pi: "pi" };
  for (let i = 0; i < argv.length; i += 2) {
    const value = argv[i + 1];
    if (!value) throw new Error(`${argv[i]} needs a value`);
    if (argv[i] === "--model") args.model = value;
    else if (argv[i] === "--out") args.out = value;
    else if (argv[i] === "--pi") args.pi = value;
    else if (argv[i] === "--only") args.only = value.split(",");
    else throw new Error(`Unknown option ${argv[i]}`);
  }
  if (!args.model.includes("/")) throw new Error("Pass --model <provider/id>");
  const unknown = args.only.filter((name) => !SCENARIOS.some((s) => s.name === name));
  if (unknown.length > 0) throw new Error(`Unknown recording: ${unknown.join(", ")}`);
  return args;
}

async function main(): Promise<void> {
  const { model, out, only, pi } = parseRecordArgs(process.argv.slice(2));
  mkdirSync(out, { recursive: true });
  const extraWords = existsSync(PATTERNS_FILE)
    ? parsePatterns(readFileSync(PATTERNS_FILE, "utf8"))
    : [];
  let failed = 0;
  for (const scenario of SCENARIOS) {
    if (only.length > 0 && !only.includes(scenario.name)) continue;
    try {
      const lines = await recordPi({ scenario, model, piBinary: pi, extraWords });
      const text = lines.map((line) => `${JSON.stringify(line)}\n`).join("");
      writeFileSync(join(out, `${scenario.name}.jsonl`), text);
      console.log(`✔ ${scenario.name}: ${lines.length} lines`);
    } catch (err) {
      failed++;
      console.error(`✘ ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  if (failed > 0) process.exit(1);
}

if (import.meta.main) {
  await main();
}
