// Decides which files an agent may change without asking, once a person turned that on for a chat.
// Spec: PLAN.md M4-06. When in doubt, the answer is no.
import { lstatSync, realpathSync } from "node:fs";
import { join, sep } from "node:path";
import { namesSecrets } from "../../extensions/cockpit-gate.ts";

/** macOS takes some other characters for the same name, so those always ask. */
const PLAIN = /^[ !#-&(-~]+$/;
/** Changing these can make something run later, or tells agents what to do. */
const RUNS_LATER =
  /^(?:\..*|node_modules|package\.json|.*[.-]lock(?:b|\..*)?|bunfig\.toml|(?:gnu)?makefile|.*\.mk|justfile|jenkinsfile|.*dockerfile.*|(?:docker-)?compose\..*|(?:agents|claude|gemini)(?:\..*)?\.md)$/i;

/** True for a file that already is something special: a link, a program, or one that is in two places. */
function isSpecial(path: string): boolean {
  const stats = lstatSync(path, { throwIfNoEntry: false });
  if (!stats) return false;
  return !stats.isFile() || stats.nlink > 1 || (stats.mode & 0o111) !== 0;
}

/** The nearest folder on the way to `path` that is there. New ones are made on the way. */
function nearest(folders: string[], cwd: string): string {
  const path = join(cwd, ...folders);
  return lstatSync(path, { throwIfNoEntry: false }) ? path : nearest(folders.slice(0, -1), cwd);
}

/** `path` is where the change really ends up, seen from the project's folder. */
export function isSafeEdit(path: string, folder: string): boolean {
  if (!PLAIN.test(path) || namesSecrets(path)) return false;
  const parts = path.split("/");
  if (parts.some((part) => part === "" || RUNS_LATER.test(part))) return false;
  try {
    const cwd = realpathSync(folder);
    const parent = nearest(parts.slice(0, -1), cwd);
    // Nothing may lead away, and the name has to be spelled as it is on the disk.
    if (realpathSync.native(parent) !== parent || !`${parent}${sep}`.startsWith(`${cwd}${sep}`)) {
      return false;
    }
    return !isSpecial(join(cwd, path));
  } catch {
    return false;
  }
}
