import { afterAll, expect, test } from "bun:test";
import { chmodSync, mkdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { findFolders } from "../src/folders.ts";
import { tempFolders } from "./helpers/samples.ts";

const folders = tempFolders();
afterAll(folders.clean);

const SHA = "0123456789012345678901234567890123456789";

function tree(...paths: string[]) {
  const root = realpathSync(folders.make());
  for (const path of paths) mkdirSync(join(root, path), { recursive: true });
  const git = (path: string, head = "ref: refs/heads/main") => {
    mkdirSync(join(root, path, ".git"), { recursive: true });
    writeFileSync(join(root, path, ".git/HEAD"), `${head}\n`);
  };
  const names = async (...roots: string[]) =>
    (await findFolders(roots.length > 0 ? roots : [root])).map(({ path }) =>
      path.slice(root.length + 1),
    );
  return { root, git, names };
}

test("lists what is right below the root, and git folders further down", async () => {
  const { git, names } = tree("notes", "group/plain", ".hidden", "shop/node_modules/left");
  git("group/deep/app");
  git("group/a/b/too-deep");
  git("shop");
  git("shop/packages/inner");
  git("shop/node_modules/left");
  git(".hidden/repo");
  expect(await names()).toEqual([
    ...["group/deep/app", "group", "shop/packages/inner", "notes", "shop"],
  ]);
});

test("reads the branch without running git", async () => {
  const { root, git } = tree("plain", "broken/.git", "worktree", "lost");
  git("main");
  git("feature", "ref: refs/heads/fix/login");
  git("detached", SHA);
  git("main/.git/worktrees/w", "x");
  writeFileSync(join(root, "main/.git/worktrees/w/HEAD"), "ref: refs/heads/side\n");
  writeFileSync(join(root, "worktree/.git"), "gitdir: ../main/.git/worktrees/w\n");
  writeFileSync(join(root, "lost/.git"), "gitdir: /not/there\n");
  const found = await findFolders([root]);
  expect(Object.fromEntries(found.map(({ name, branch }) => [name, branch]))).toEqual({
    ...{ main: "main", feature: "fix/login", worktree: "side" },
    ...{ broken: undefined, detached: undefined, lost: undefined, plain: undefined },
  });
  expect(found.find(({ name }) => name === "main")?.path).toBe(join(root, "main"));
});

test("does not follow links, and survives what it can't read", async () => {
  const { root, git, names } = tree("locked", "open");
  const other = tree("secret");
  symlinkSync(other.root, join(root, "link"));
  git("locked/inside");
  chmodSync(join(root, "locked"), 0);
  try {
    expect(await names()).toEqual(["locked", "open"]);
  } finally {
    chmodSync(join(root, "locked"), 0o755);
  }
});

test("a root can be missing, a git folder, or inside another root", async () => {
  const { root, git, names } = tree("group/one");
  git("group");
  expect(await names(root, join(root, "group"), root, "/not/there")).toEqual([
    ...["group", "group/one"],
  ]);
  expect(await names(join(root, "group"))).toEqual(["group", "group/one"]);
});
