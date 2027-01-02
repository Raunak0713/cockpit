// Knows a few commands that only look, so that nobody has to be asked. Spec: PLAN.md M4-06.
// Unlike the risk labels, this does allow things. So it is a short list of what is known to be safe,
// and everything else is not. When in doubt, the answer is no.
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { whyPrivate } from "../../extensions/cockpit-gate.ts";

/** Words with single spaces between them. Nothing in here means anything to a shell. */
const PLAIN = /^[\w./-]+(?: [\w./-]+)*$/;
const LS_OPTIONS = /^-[1AFGRSahlrt]+$/;

const GIT_ACTIONS = [
  { name: "status", options: /^(?:-s|-b|-sb|--short|--branch|--porcelain)$/ },
  { name: "branch", options: /^(?:-a|-r|-v|-vv|--list|--show-current)$/ },
  { name: "log", options: /^(?:--oneline|--graph|--decorate|-\d+)$/ },
];
/** Settings of a repo that make git run other programs, or read somewhere else. */
const GIT_RUNS =
  /fsmonitor|filter|include|hookspath|command|external|textconv|submodule|worktree|gpg|signature|promisor|partialclone|pager/i;
/** Settings of a project that change how pi runs each command. */
const PI_SHELL = /shell/i;

/** False if there is no such file. Throws if it is there but can't be read. */
function mentions(path: string, words: RegExp): boolean {
  if (!lstatSync(path, { throwIfNoEntry: false })) return false;
  return words.test(readFileSync(path).toString());
}

function isCalmRepo(cwd: string): boolean {
  const git = join(cwd, ".git");
  // Without a folder of its own, git would go and look for one somewhere else.
  return lstatSync(git).isDirectory() && !mentions(join(git, "config"), GIT_RUNS);
}

function onlyLists(args: string[], cwd: string): boolean {
  return args.every((arg) => {
    if (arg.startsWith("-")) return LS_OPTIONS.test(arg);
    // The shell goes up from where a link leads, and not from where the link is.
    return !arg.split("/").includes("..") && whyPrivate({ path: arg }, cwd) === null;
  });
}

/** The project may have a program of its own behind a familiar name. */
function isFromElsewhere(program: string, cwd: string, which: typeof Bun.which): boolean {
  const path = which(program);
  return path !== null && !`${realpathSync(resolve(cwd, path))}${sep}`.startsWith(`${cwd}${sep}`);
}

/** Whether this command, run in the project's own folder, can do nothing but show names and states. */
export function looksOnly(command: string, folder: string, which = Bun.which): boolean {
  if (!PLAIN.test(command)) return false;
  const [program = "", ...args] = command.split(" ");
  try {
    const cwd = realpathSync(folder);
    if (mentions(join(cwd, ".pi/settings.json"), PI_SHELL)) return false;
    if (!isFromElsewhere(program, cwd, which)) return false;
    if (program === "pwd") return args.length === 0;
    if (program === "ls") return onlyLists(args, cwd);
    if (program !== "git") return false;
    const [action, ...options] = args;
    const known = GIT_ACTIONS.find(({ name }) => name === action);
    return options.every((each) => known?.options.test(each)) && !!known && isCalmRepo(cwd);
  } catch {
    return false;
  }
}
