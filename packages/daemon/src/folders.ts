// Finds the folders in which an agent may start. Spec: PLAN.md M4-01.
import { readdir, readFile, realpath, stat } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import type { Folder } from "@cockpit/protocol";

/** How deep to look for git folders below a root. */
const DEPTH = 3;
const BRANCH = /^ref: refs\/heads\/(.+)$/;

/** From git's own files, because running git for each folder would be slow. */
async function branchOf(folder: string): Promise<{ branch?: string }> {
  const git = join(folder, ".git");
  try {
    const isFolder = (await stat(git)).isDirectory();
    // In a worktree, `.git` is a file that says where the rest is.
    const link = isFolder ? "" : (await readFile(git, "utf8")).trim().replace(/^gitdir: /, "");
    const head = await readFile(join(isFolder ? git : resolve(folder, link), "HEAD"), "utf8");
    const branch = BRANCH.exec(head.trim())?.[1];
    return branch ? { branch } : {};
  } catch {
    return {};
  }
}

/** Everything right below `root`, and git folders further down. Links are not followed. */
async function look(folder: string, depth: number): Promise<Folder[]> {
  const entries = await readdir(folder, { withFileTypes: true }).catch(() => []);
  const isGit = entries.some(({ name }) => name === ".git");
  const own = { path: folder, name: basename(folder), ...(isGit ? await branchOf(folder) : {}) };
  const below = entries.filter(
    (entry) => entry.isDirectory() && !entry.name.startsWith(".") && entry.name !== "node_modules",
  );
  const found =
    depth === DEPTH
      ? []
      : await Promise.all(below.map(({ name }) => look(join(folder, name), depth + 1)));
  return [...(isGit || depth === 1 ? [own] : []), ...found.flat()];
}

export async function findFolders(roots: string[]): Promise<Folder[]> {
  const real = await Promise.all(roots.map((root) => realpath(root).catch(() => null)));
  const found = await Promise.all(
    [...new Set(real)].map((root) => (root === null ? [] : look(root, 0))),
  );
  // One root can be inside another.
  const byPath = new Map(found.flat().map((folder) => [folder.path, folder]));
  return [...byPath.values()].sort(
    (a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path),
  );
}
