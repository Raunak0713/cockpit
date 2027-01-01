// What each known program can do, for risk labels. Spec: PLAN.md 4.3 and M0-05.
// These are hints for the person reading an approval. Nothing is ever allowed because of them.
import { parseShell, type ShellCommand } from "./shell.ts";

export interface CommandFlags {
  destructive: boolean;
  network: boolean;
  /** Part of the command decides what runs in a way this file cannot read. */
  opaque: boolean;
  /** The text ended in the middle of a quote or a group. */
  incomplete: boolean;
}

export interface CommandContext {
  isSensitive: (path: string) => boolean;
}

interface Call {
  args: string[];
  command: ShellCommand;
  /** Reads what a download tool prints. */
  fromNetwork: boolean;
  /** Arguments come from `find` or `xargs`, so the targets are not visible. */
  manyTargets: boolean;
}

type Rule = (call: Call, scan: Scan) => void;

const MAX_DEPTH = 8;
const DOWNLOADERS = new Set(["curl", "wget"]);
const SHELLS = new Set(["sh", "bash", "zsh", "dash", "ksh", "fish"]);
const FORK_BOMB = /:\s*\(\s*\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/;
const SAFE_DEVICE = /^\/dev\/(?:null|zero|stdin|stdout|stderr|tty|fd\/\d+)$/;
const ASSIGNMENT = /^[A-Za-z_]\w*\+?=/;
const KEYWORDS = new Set([
  "{",
  "}",
  "!",
  "if",
  "then",
  "elif",
  "else",
  "fi",
  "while",
  "until",
  "do",
  "done",
  "time",
]);

/** Programs that run the rest of their arguments, with their options that take a value. */
const WRAPPERS: Record<string, string[]> = {
  sudo: ["-u", "-g", "-h", "-p", "-C", "-T", "-r", "-t", "-D", "-U"],
  doas: ["-u", "-C"],
  env: ["-u", "-C", "-P", "-S"],
  nohup: [],
  nice: ["-n"],
  exec: ["-a"],
  builtin: [],
  timeout: ["-s", "-k"],
  gtimeout: ["-s", "-k"],
  stdbuf: ["-i", "-o", "-e"],
  caffeinate: ["-t", "-w"],
  setsid: [],
  watch: ["-n"],
  xargs: ["-I", "-J", "-R", "-S", "-n", "-P", "-L", "-s", "-d", "-E", "-a"],
};

/** Options that make an interpreter run text from the command line. */
const INLINE_CODE: Record<string, RegExp> = {
  python: /^-[a-zA-Z]*c/,
  node: /^(?:-e|-p|-pe|--eval|--print)(?:=|$)/,
  bun: /^(?:-e|-p|--eval|--print)(?:=|$)/,
  tsx: /^(?:-e|-p|--eval|--print)(?:=|$)/,
  perl: /^-[a-zA-Z0-9.]*[eE]/,
  ruby: /^-[a-zA-Z]*e/,
  php: /^(?:-r|--run)/,
  osascript: /^-e/,
};
const INTERPRETER_VALUES = [
  "-W",
  "-X",
  "-r",
  "--require",
  "-I",
  "--import",
  "--loader",
  "-M",
  "-l",
];

const PACKAGE_MANAGER_VALUES = ["--prefix", "-C", "--dir", "--cwd", "--filter", "-F", "-w"];
const PACKAGE_DOWNLOADS = new Set(
  "install i add ci update upgrade up x exec dlx create init outdated audit info view".split(" "),
);

const hasShort = (args: string[], letters: string): boolean =>
  args.some((a) => /^-[a-zA-Z]+$/.test(a) && [...letters].some((l) => a.includes(l)));
const hasLong = (args: string[], ...names: string[]): boolean =>
  args.some((a) => names.some((n) => a === n || a.startsWith(`${n}=`)));
/** GNU tools accept any clear start of a long option, such as `--recurs`. */
const isRecursive = (args: string[]): boolean =>
  hasShort(args, "rR") || args.some((a) => a.length > 4 && "--recursive".startsWith(a));

/** Drops leading options, and the values of those that take one. */
function afterOptions(args: string[], withValue: string[]): string[] {
  let i = 0;
  while (i < args.length) {
    const arg = args[i] ?? "";
    if (arg === "--") return args.slice(i + 1);
    if (!arg.startsWith("-") || arg === "-") break;
    i += withValue.includes(arg) ? 2 : 1;
  }
  return args.slice(i);
}

function beforeDashes(args: string[]): string[] {
  const end = args.indexOf("--");
  return end === -1 ? args : args.slice(0, end);
}

function programName(word: string): string {
  const name = word.slice(word.lastIndexOf("/") + 1).toLowerCase();
  return /^python[\d.]*$/.test(name) ? "python" : /^pip[\d.]*$/.test(name) ? "pip" : name;
}

/** `$CMD`, `$(echo rm)`, `{rm,-rf}` and `/bin/r?` only become a program when the shell runs them. */
function isUnknownProgram(word: string): boolean {
  if (word === "[" || word === "[[") return false;
  const last =
    word.endsWith(")") || word.endsWith("`") ? word : word.slice(word.lastIndexOf("/") + 1);
  return /[$`*?[{]/.test(last);
}

function stripSqlComments(text: string): string {
  return text.replace(/--[^\n]*/g, " ").replace(/\/\*[\s\S]*?\*\//g, " ");
}

function isDestructiveSql(text: string, sure: boolean): boolean {
  const sql = stripSqlComments(text);
  const drop = sure
    ? /\b(?:DROP|TRUNCATE)\s+\w/i
    : /\bDROP\s+(?:TABLE|DATABASE|SCHEMA|VIEW|INDEX|ROLE|USER)\b|\bTRUNCATE\s+TABLE\b/i;
  if (drop.test(sql)) return true;
  return sql.split(";").some((s) => /\bDELETE\s+FROM\b/i.test(s) && !/\bWHERE\b/i.test(s));
}

const destructive: Rule = (_call, scan) => {
  scan.flags.destructive = true;
};
const network: Rule = (_call, scan) => {
  scan.flags.network = true;
};
const destructiveIf =
  (test: (args: string[]) => boolean): Rule =>
  ({ args }, scan) => {
    if (test(args)) scan.flags.destructive = true;
  };
const sql: Rule = ({ command }, scan) => {
  scan.flags.destructive ||= isDestructiveSql(scan.textFor(command), true);
};
/** The last argument is the target; everything else is only read. */
const writesLast: Rule = ({ args }, scan) => {
  const target = args.at(-1);
  const named = args.find((a) => a.startsWith("--target-directory="))?.split("=")[1];
  const short = args[args.indexOf("-t") + 1];
  for (const path of [target, named, args.includes("-t") ? short : undefined]) {
    if (path !== undefined && scan.ctx.isSensitive(path)) scan.flags.destructive = true;
  }
};
const writesAny: Rule = ({ args }, scan) => {
  if (args.some((a) => scan.ctx.isSensitive(a))) scan.flags.destructive = true;
};

const remove: Rule = (call, scan) => {
  if (call.manyTargets || isRecursive(beforeDashes(call.args))) scan.flags.destructive = true;
  writesAny(call, scan);
};

const changeMode: Rule = (call, scan) => {
  if (hasShort(call.args, "R") || hasLong(call.args, "--recursive")) scan.flags.destructive = true;
  writesAny(call, scan);
};

const kill = destructiveIf((args) => {
  const signal = args[0] === "-s" || args[0] === "-n" ? args[1] : args[0]?.replace(/^-/, "");
  return args[0]?.startsWith("-") === true && /^(?:9|(?:SIG)?KILL)$/i.test(signal ?? "");
});

const packageManager: Rule = ({ args }, scan) => {
  const [sub] = afterOptions(args, PACKAGE_MANAGER_VALUES);
  if (sub === "publish" || sub === "unpublish") {
    scan.flags.destructive = true;
    scan.flags.network = true;
  } else if (sub !== undefined && PACKAGE_DOWNLOADS.has(sub)) {
    scan.flags.network = true;
  }
};

const gh: Rule = ({ args }, scan) => {
  scan.flags.network = true;
  const method = args[args.findIndex((a) => a === "-X" || a === "--method") + 1];
  const deletes = args[1] === "delete" || (args[0] === "api" && method?.toUpperCase() === "DELETE");
  if (deletes || hasLong(args, "--method=DELETE", "-XDELETE")) scan.flags.destructive = true;
};

const GIT_NETWORK = new Set(["push", "pull", "fetch", "clone", "ls-remote", "lfs"]);
/** Options that make git run another program. */
const GIT_RUNS = /^(?:alias\.|core\.(?:sshcommand|pager|editor|hookspath|fsmonitor))/i;

const GIT_DESTRUCTIVE: Record<string, (args: string[]) => boolean> = {
  reset: (a) => a.includes("--hard"),
  clean: (a) => !hasShort(a, "n") && !a.includes("--dry-run"),
  checkout: (a) => a.includes(".") || a.includes("--") || hasShort(a, "f") || a.includes("--force"),
  switch: (a) => hasShort(a, "fC") || hasLong(a, "--force", "--discard-changes", "--force-create"),
  restore: (a) =>
    !(hasShort(a, "S") || a.includes("--staged")) || hasShort(a, "W") || a.includes("--worktree"),
  branch: (a) => hasShort(a, "DMf") || a.includes("--force"),
  push: (a) =>
    hasShort(a, "fd") ||
    hasLong(a, "--force", "--force-with-lease", "--delete", "--mirror", "--prune") ||
    a.some((x) => x.startsWith("+") || x.startsWith(":")),
  stash: (a) => a[0] === "drop" || a[0] === "clear",
  reflog: (a) => a[0] === "expire" || a[0] === "delete",
  "update-ref": (a) => a.includes("-d"),
  "filter-branch": () => true,
  "filter-repo": () => true,
  worktree: (a) => a[0] === "remove" && (hasShort(a, "f") || a.includes("--force")),
};

const git: Rule = (call, scan) => {
  const withValue = ["-C", "-c", "--git-dir", "--work-tree", "--namespace", "--exec-path"];
  const [sub = "", ...args] = afterOptions(call.args, withValue);
  const settings = call.args.filter((_a, i) => call.args[i - 1] === "-c");
  if (settings.some((s) => GIT_RUNS.test(s))) scan.flags.opaque = true;
  if (GIT_NETWORK.has(sub)) scan.flags.network = true;
  if (sub === "remote" && args[0] === "update") scan.flags.network = true;
  if (sub === "submodule" && (args[0] === "update" || args[0] === "add")) scan.flags.network = true;
  if (sub === "submodule" && args[0] === "foreach") {
    scan.text(afterOptions(args.slice(1), []).join(" "));
  }
  if (Object.hasOwn(GIT_DESTRUCTIVE, sub) && GIT_DESTRUCTIVE[sub]?.(args)) {
    scan.flags.destructive = true;
  }
};

const find: Rule = (call, scan) => {
  if (call.args.includes("-delete")) scan.flags.destructive = true;
  call.args.forEach((arg, i) => {
    if (!/^-(?:exec|ok)(?:dir)?$|^(?:-x|-X|--exec|--exec-batch)$/.test(arg)) return;
    const rest = call.args.slice(i + 1);
    const end = rest.findIndex((a) => a === ";" || a === "+");
    scan.words(end === -1 ? rest : rest.slice(0, end), { ...call, manyTargets: true });
  });
};

/** Runs what arrives on standard input. */
function runsInput(call: Call, scan: Scan): void {
  const input = call.command.redirects.find((r) => r.op.startsWith("<<"));
  if (call.fromNetwork) scan.flags.destructive = true;
  else if (call.command.piped || input !== undefined) scan.flags.opaque = true;
}

/** `sh -c "$(curl …)"`, `eval "$(curl …)"` and `source <(curl …)` run whatever was downloaded. */
function runsDownload({ command }: Call, scan: Scan): boolean {
  const found = scan.downloads(command.nested);
  if (found) scan.flags.destructive = true;
  return found;
}

const shell: Rule = (call, scan) => {
  if (runsDownload(call, scan)) return;
  const inline = call.args.findIndex((a) => /^-[a-zA-Z]*c$/.test(a));
  const rest = afterOptions(call.args.slice(Math.max(inline, 0)), ["-o", "-O"]);
  if (inline !== -1) {
    scan.text(rest[0] ?? "");
    return;
  }
  if (rest.length > 0 && !hasShort(call.args, "s")) return;
  const input = call.command.redirects.find((r) => r.op.startsWith("<<"));
  if (input === undefined) runsInput(call, scan);
  else scan.text(input.body ?? input.target);
};

const evaluate: Rule = (call, scan) => {
  if (!runsDownload(call, scan)) scan.text(call.args.join(" "));
};

const source: Rule = (call, scan) => {
  runsDownload(call, scan);
};

const interpreter =
  (name: string): Rule =>
  (call, scan) => {
    const inline = INLINE_CODE[name];
    let i = 0;
    while (i < call.args.length) {
      const arg = call.args[i] ?? "";
      if (name === "python" && arg === "-m") {
        scan.words(call.args.slice(i + 1), call);
        return;
      }
      if (inline?.test(arg)) {
        scan.flags.opaque = true;
        return;
      }
      if (!arg.startsWith("-") || arg === "-") break;
      i += INTERPRETER_VALUES.includes(arg) ? 2 : 1;
    }
    if (i >= call.args.length || call.args[i] === "-") runsInput(call, scan);
  };

const SSH_VALUES = "bcDEeFIiJLlmOopQRSWw".split("").map((l) => `-${l}`);

const RULES: Record<string, Rule> = {
  rm: remove,
  git,
  gh,
  find,
  fd: find,
  eval: evaluate,
  source,
  ".": source,
  trap: ({ args }, scan) => scan.text(args[0] ?? ""),
  su: destructive,
  dd: destructive,
  shred: destructive,
  truncate: destructive,
  wipefs: destructive,
  shutdown: destructive,
  reboot: destructive,
  halt: destructive,
  poweroff: destructive,
  killall: destructive,
  pkill: destructive,
  dropdb: destructive,
  kill,
  chmod: changeMode,
  chown: changeMode,
  chgrp: changeMode,
  tee: writesAny,
  mv: writesAny,
  cp: writesLast,
  ln: writesLast,
  install: writesLast,
  rsync: (call, scan) => {
    scan.flags.network = true;
    if (call.args.some((a) => a.startsWith("--delete"))) scan.flags.destructive = true;
    writesLast(call, scan);
  },
  diskutil: destructiveIf((args) =>
    args.some((a) => /^(?:erase|delete|partitionDisk|reformat|zeroDisk|secureErase)/i.test(a)),
  ),
  launchctl: destructiveIf((args) => ["bootout", "remove", "unload"].includes(args[0] ?? "")),
  crontab: destructiveIf((args) => args.includes("-r")),
  psql: sql,
  mysql: sql,
  mariadb: sql,
  sqlite3: sql,
  duckdb: sql,
  "redis-cli": destructiveIf((args) => args.some((a) => /^flush(?:all|db)$/i.test(a))),
  npm: packageManager,
  pnpm: packageManager,
  yarn: (call, scan) => {
    if (call.args.length === 0) scan.flags.network = true;
    packageManager(call, scan);
  },
  bun: (call, scan) => {
    packageManager(call, scan);
    interpreter("bun")(call, scan);
  },
  cargo: packageManager,
  pip: packageManager,
  pipx: packageManager,
  uv: packageManager,
  brew: packageManager,
  gem: packageManager,
  npx: network,
  pnpx: network,
  bunx: network,
  uvx: network,
  curl: network,
  wget: network,
  nc: network,
  ncat: network,
  netcat: network,
  scp: network,
  sftp: network,
  ftp: network,
  telnet: network,
  ssh: (call, scan) => {
    scan.flags.network = true;
    scan.text(afterOptions(call.args, SSH_VALUES).slice(1).join(" "));
  },
  awk: ({ args }, scan) => {
    if (args.some((a) => /\bsystem\s*\(|\|\s*getline|\|\s*"/.test(a))) scan.flags.opaque = true;
  },
  deno: ({ args }, scan) => {
    if (args[0] === "eval") scan.flags.opaque = true;
  },
};
for (const name of SHELLS) RULES[name] = shell;
for (const name of Object.keys(INLINE_CODE)) RULES[name] ??= interpreter(name);

/** Programs whose arguments are text to show, search or record, never SQL to run. */
const TEXT_ONLY = new Set("echo printf grep egrep fgrep rg ag git gh cat sed awk".split(" "));

export function isKnownProgram(word: string): boolean {
  const name = programName(word);
  return Object.hasOwn(RULES, name) || Object.hasOwn(WRAPPERS, name) || name.startsWith("mkfs");
}

class Scan {
  readonly flags: CommandFlags = {
    destructive: false,
    network: false,
    opaque: false,
    incomplete: false,
  };
  private depth = 0;
  private source = "";

  constructor(readonly ctx: CommandContext) {}

  text(text: string): void {
    if (this.depth >= MAX_DEPTH) {
      this.flags.opaque = true;
      return;
    }
    const outer = this.source;
    this.depth++;
    this.source = text;
    if (FORK_BOMB.test(text)) this.flags.destructive = true;
    const { commands, complete } = parseShell(text);
    if (!complete) this.flags.incomplete = true;
    this.commands(commands);
    this.source = outer;
    this.depth--;
  }

  /**
   * SQL can arrive as an argument, a here-document or through a pipe. Words go on separate lines so
   * that an option such as `--quiet` is not read as an SQL comment that hides the rest.
   */
  textFor({ words, piped, redirects }: ShellCommand): string {
    const args = words.join("\n");
    return piped || redirects.length > 0 ? `${args}\n;${this.source}` : args;
  }

  downloads(commands: ShellCommand[]): boolean {
    return commands.some(
      (c) => c.words.some((w) => DOWNLOADERS.has(programName(w))) || this.downloads(c.nested),
    );
  }

  private commands(commands: ShellCommand[]): void {
    let fromNetwork = false;
    for (const command of commands) {
      fromNetwork = command.piped && fromNetwork;
      this.commands(command.nested);
      for (const { op, target } of command.redirects) {
        if (!op.includes(">")) continue;
        const device = target.startsWith("/dev/") && !SAFE_DEVICE.test(target);
        if (device || this.ctx.isSensitive(target)) this.flags.destructive = true;
      }
      this.words(command.words, { args: [], command, fromNetwork, manyTargets: false });
      fromNetwork ||= this.downloads([command]);
    }
  }

  words(words: string[], call: Call): void {
    let rest = words;
    if (rest[0] === "function") rest = rest.slice(2);
    while (rest[0] !== undefined && (KEYWORDS.has(rest[0]) || ASSIGNMENT.test(rest[0]))) {
      rest = rest.slice(1);
    }
    const [program, ...args] = rest;
    if (program === undefined) return;
    if (isUnknownProgram(program)) this.flags.opaque = true;
    const name = programName(program);

    if (name === "command" && /^-[vV]/.test(args[0] ?? "")) return;
    if (name === "command") {
      this.words(afterOptions(args, []), call);
      return;
    }
    if (Object.hasOwn(WRAPPERS, name)) {
      if (name === "sudo" || name === "doas") this.flags.destructive = true;
      const inner = afterOptions(args, WRAPPERS[name] ?? []);
      const skipsDuration = name === "timeout" || name === "gtimeout";
      this.words(skipsDuration ? inner.slice(1) : inner, {
        ...call,
        manyTargets: call.manyTargets || name === "xargs",
      });
      return;
    }
    if (/^(?:mkfs|newfs)(?:[._]|$)/.test(name)) this.flags.destructive = true;
    if (Object.hasOwn(RULES, name)) RULES[name]?.({ ...call, args }, this);
    if (!TEXT_ONLY.has(name) && isDestructiveSql(args.join("\n"), false)) {
      this.flags.destructive = true;
    }
  }
}

export function scanCommand(command: string, ctx: CommandContext): CommandFlags {
  const scan = new Scan(ctx);
  scan.text(command);
  return scan.flags;
}
