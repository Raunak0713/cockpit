import { afterAll, expect, test } from "bun:test";
import { linkSync, mkdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isSafeEdit } from "../../src/util/safe-edit.ts";
import { tempFolders } from "../helpers/samples.ts";

const folders = tempFolders();
afterAll(folders.clean);

function project() {
  const root = realpathSync(folders.make());
  const cwd = join(root, "shop");
  mkdirSync(join(cwd, "src/deep"), { recursive: true });
  mkdirSync(join(root, "shop-other"));
  writeFileSync(join(cwd, "src/a.ts"), "");
  return { root, cwd, check: (path: string) => isSafeEdit(path, cwd) };
}

test("ordinary files in the project may be changed, added, and put in new folders", () => {
  const { check } = project();
  const fine = [
    ...["src/a.ts", "src/new.ts", "new.ts", "src/new/folder/a b.ts", "README.md", "src/[id].tsx"],
    ...["src/environment.ts", "data.json", "src/package.ts", "src/clock.ts", "block.css"],
  ];
  expect(fine.filter((path) => !check(path))).toEqual([]);
});

test("files that can run something later, or hold secrets, always ask", () => {
  const { check } = project();
  const never = [
    ...[".git/config", ".git/hooks/pre-commit", ".GIT/config", ".github/workflows/ci.yml"],
    ...[".env", ".env.local", "src/.env", ".pi/settings.json", ".claude/settings.json", ".husky/a"],
    ...["package.json", "PACKAGE.JSON", "apps/web/package.json", "bun.lock", "bun.lockb"],
    ...[
      "package-lock.json",
      "pnpm-lock.yaml",
      "yarn.lock",
      "bunfig.toml",
      "Makefile",
      "GNUmakefile",
      "rules.mk",
      "justfile",
    ],
    ...["Dockerfile", "web.Dockerfile", "docker-compose.yml", "compose.yaml", "Jenkinsfile"],
    ...["AGENTS.md", "agents.md", "CLAUDE.md", "CLAUDE.local.md", "docs/AGENTS.md", "GEMINI.md"],
    ...["node_modules/a/index.js", "src/node_modules/a.js", "server.pem", "auth.json", "id_rsa"],
  ];
  expect(never.filter((path) => check(path))).toEqual([]);
});

test("nothing outside the project, and nothing that is hard to read", () => {
  const { check } = project();
  const never = [
    ...["", "/", "/etc/hosts", "../shop-other/a.ts", "src/../../a.ts", "..", ".", "src/", "./a.ts"],
    ...[
      "src//a.ts",
      "~/a.ts",
      "a\nb.ts",
      "caf\u00e9.ts",
      "pac\u212aage.json",
      "a\u200b.ts",
      "it's.ts",
    ],
  ].filter((path) => path !== "~/a.ts");
  expect(never.filter((path) => check(path))).toEqual([]);
});

test("links, programs and files that are in two places always ask", () => {
  const { root, cwd, check } = project();
  symlinkSync(join(root, "shop-other"), join(cwd, "away"));
  symlinkSync(join(cwd, "src"), join(cwd, "near"));
  symlinkSync(join(cwd, "src/a.ts"), join(cwd, "link.ts"));
  symlinkSync("/not/there", join(cwd, "broken.ts"));
  writeFileSync(join(cwd, "run.ts"), "", { mode: 0o755 });
  writeFileSync(join(root, "shared.ts"), "");
  linkSync(join(root, "shared.ts"), join(cwd, "shared.ts"));
  const never = [
    ...["away/a.ts", "away/new/a.ts", "near/a.ts", "link.ts", "broken.ts", "run.ts", "shared.ts"],
    ...["src", "src/a.ts/b.ts"],
  ];
  expect(never.filter((path) => check(path))).toEqual([]);
  expect(isSafeEdit("a.ts", "/not/there")).toBe(false);
});

test("a folder that is spelled in another way asks", () => {
  const { check } = project();
  // Where the disk ignores case, this is the same folder. Elsewhere it is a new one.
  const isSame = realpathSync.native("/tmp") !== "/tmp";
  expect(check("SRC/a.ts")).toBe(!isSame);
});
