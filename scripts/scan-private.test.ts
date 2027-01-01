import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { formatFinding, parsePatterns, scanLine, scanRepo } from "./scan-private.ts";

// Made-up names, joined so that this file passes its own scan.
const NAME = "zelda42";
const MAC_HOME = ["", "Users", NAME].join("/");
const LINUX_HOME = ["", "home", NAME].join("/");
const TAILNET = ["zeldas-mac", "tail1a2b", "ts.net"].join(".");

describe("scanLine", () => {
  test("finds real home paths, also in folder-name form", () => {
    expect(scanLine(`cd ${MAC_HOME}/code`, [])).toEqual(["home path"]);
    expect(scanLine(`"${LINUX_HOME}"`, [])).toEqual(["home path"]);
    expect(scanLine(`~/.pi/--Users-${NAME}-code--/x`, [])).toEqual(["home path"]);
    expect(scanLine(`/Users/you/a ${MAC_HOME}/b`, [])).toEqual(["home path"]);
  });

  test("allows placeholders and look-alikes", () => {
    for (const line of [
      "/Users/you/Documents",
      "/Users/dev/x",
      "/Users/<name>",
      "/home/u/a",
      "/Users/",
      "https://example.com/home/page",
      "the Users-guide-book",
    ]) {
      expect(scanLine(line, [])).toEqual([]);
    }
  });

  test("finds real tailnet addresses but not examples", () => {
    expect(scanLine(`https://${TAILNET}/health`, [])).toEqual(["tailnet address"]);
    expect(scanLine(TAILNET.toUpperCase(), [])).toEqual(["tailnet address"]);
    for (const line of ["mac.tailnet.ts.net", "https://<mac>.<tailnet>.ts.net/x", "*.ts.net"]) {
      expect(scanLine(line, [])).toEqual([]);
    }
  });

  test("finds private patterns as plain text, whatever the case", () => {
    const patterns = parsePatterns(`# mine\n\n  ${NAME}@mail.test  \r\na.b\n`);
    expect(patterns).toEqual([`${NAME}@mail.test`, "a.b"]);
    expect(scanLine(`by ${NAME.toUpperCase()}@Mail.test`, patterns)).toEqual(["private pattern 1"]);
    expect(scanLine("axb", patterns)).toEqual([]);
    expect(scanLine("a.b", patterns)).toEqual(["private pattern 2"]);
    expect(scanLine("(a.b)", patterns)).toEqual(["private pattern 2"]);
    // A short name may be part of a longer public one, such as a GitHub account.
    expect(scanLine("a.b13 xa.b", patterns)).toEqual([]);
    expect(scanLine("a.b13 a.b", patterns)).toEqual(["private pattern 2"]);
  });
});

describe("scanRepo", () => {
  const root = mkdtempSync(join(tmpdir(), "cockpit-private-"));
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  // Inside a git hook, GIT_DIR and friends point at the real repo. Never let them reach this one.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")),
  );
  const git = (...args: string[]) => {
    const run = Bun.spawnSync(["git", ...args], { cwd: root, env });
    expect(run.exitCode).toBe(0);
  };
  git("init", "-q");

  test("an empty repo is clean", () => {
    expect(scanRepo(root, env)).toEqual([]);
  });

  test("reports the file and line of staged text, and never the text", () => {
    writeFileSync(join(root, "a b.md"), `ok\n\n${MAC_HOME}/x\n`);
    writeFileSync(join(root, "clean.md"), "fine\n");
    writeFileSync(join(root, "untracked.md"), `${MAC_HOME}\n`);
    git("add", "a b.md", "clean.md");
    const findings = scanRepo(root, env);
    expect(findings).toEqual([{ file: "a b.md", line: 3, rule: "home path" }]);
    expect(formatFinding(findings[0] ?? { file: "", line: 0, rule: "" })).toBe(
      "a b.md:3: home path",
    );
  });

  test("checks what will be committed, not only what is on disk", () => {
    writeFileSync(join(root, "a b.md"), "fixed on disk, not staged\n");
    expect(scanRepo(root, env).length).toBe(1);
    git("add", "a b.md");
    expect(scanRepo(root, env)).toEqual([]);
  });

  test("reads extra patterns from the ignored file and checks file names too", () => {
    mkdirSync(join(root, ".gate"));
    writeFileSync(join(root, ".gate/private-patterns.txt"), `${NAME}\n`);
    writeFileSync(join(root, `${NAME}.md`), "hello\n");
    git("add", `${NAME}.md`);
    const findings = scanRepo(root, env);
    expect(findings).toEqual([
      { file: "(hidden file name)", line: 0, rule: "private pattern 1 in a file name" },
    ]);
    expect(findings.map(formatFinding).join()).not.toContain(NAME);
  });

  test("fails loudly outside a git repo", () => {
    const outside = mkdtempSync(join(tmpdir(), "cockpit-nogit-"));
    try {
      expect(() => scanRepo(outside, env)).toThrow("git");
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });

  test("the command exits 1 on a finding, without printing it", () => {
    writeFileSync(join(root, "c.md"), `${MAC_HOME}/x\n`);
    git("add", "c.md");
    const script = join(import.meta.dir, "scan-private.ts");
    const run = Bun.spawnSync(["bun", "run", script], { cwd: root, env, stderr: "pipe" });
    const output = `${run.stdout}${run.stderr}`;
    expect(run.exitCode).toBe(1);
    expect(output).toContain("c.md:1: home path");
    expect(output).not.toContain(NAME);
  });
});
