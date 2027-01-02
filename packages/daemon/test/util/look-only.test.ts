import { afterAll, describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as fc from "fast-check";
import { looksOnly } from "../../src/util/look-only.ts";
import { tempFolders } from "../helpers/samples.ts";

const folders = tempFolders();
afterAll(folders.clean);

const CONFIG = '[core]\n\tbare = false\n[remote "origin"]\n\turl = git@example.com:me/shop.git\n';

function project({ config = CONFIG, git = true } = {}) {
  const cwd = join(realpathSync(folders.make()), "shop");
  mkdirSync(join(cwd, "src/deep"), { recursive: true });
  mkdirSync(join(cwd, ".ssh"));
  if (git) {
    mkdirSync(join(cwd, ".git"));
    writeFileSync(join(cwd, ".git/config"), config);
  }
  const check = (command: string, which?: typeof Bun.which) => looksOnly(command, cwd, which);
  return { cwd, check };
}

describe("commands that only look", () => {
  const { cwd, check } = project();
  symlinkSync("/etc", join(cwd, "away"));
  symlinkSync(join(cwd, "src/deep"), join(cwd, "near"));

  test("are known by heart", () => {
    const fine = [
      ...["pwd", "ls", "ls -la", "ls -l -a src", "ls src/deep near", "ls -R ./src", "ls -1 ."],
      ...["git status", "git status -sb", "git status --short --branch", "git branch"],
      ...["git branch --show-current", "git branch -a -vv", "git log", "git log --oneline -20"],
    ];
    expect(fine.filter((command) => !check(command))).toEqual([]);
  });

  test("have nothing attached to them", () => {
    const attached = [
      ...["ls; rm a", "ls && rm a", "ls | sh", "ls &", "ls > a", "ls\nrm a", "ls\rrm a", "ls\trm"],
      ...[
        "ls $(rm a)",
        "ls `rm a`",
        "ls $HOME",
        "ls ${" + "IFS}",
        "ls *",
        "ls {a,b}",
        "ls ~",
        "ls [a]",
      ],
      ...[
        "A=1 ls",
        "PATH=. ls",
        "ls 'a'",
        'ls "a"',
        "ls \\a",
        "(ls)",
        "!ls",
        "ls #a",
        "ls <(rm a)",
      ],
      ...[" ls", "ls ", "ls  src", "ls\n", "\nls", "", " ", "ls \u00a0a", "ls \u0430", "ls @src"],
    ];
    expect(attached.filter((command) => check(command))).toEqual([]);
  });

  test("are really these commands", () => {
    const others = [
      ...["/bin/ls", "./ls", "LS", "lsof", "sudo ls", "env ls", "command ls", "bash -c ls", "git"],
      ...["cat a", "rm a", "echo a", "find . -delete", "node a", "constructor", "pwd -P", "pwd a"],
      ...["git push", "git branch new", "git branch -D main", "git branch -m a", "git diff"],
      ...["git -C away status", "git -c a status", "git status src", "git status --ignored"],
      ...["git log -p", "git log --stat", "git log main", "git log --show-signature"],
      ...["git log --output-a", "git log --ext-diff", "git log -n 5", "git constructor"],
    ];
    expect(others.filter((command) => check(command))).toEqual([]);
  });

  test("stay inside the project and away from private places", () => {
    const away = [
      ...["ls /", "ls ..", "ls src/../..", "ls near/..", "ls /etc", "ls away", "ls away/ssh"],
      ...["ls .ssh", "ls src .ssh", "ls -la ..", "ls --color", "ls -l --", "ls -L away", "ls -H"],
    ];
    expect(away.filter((command) => check(command))).toEqual([]);
    expect(check(`ls ${cwd}/src`)).toBe(true);
  });

  test("never hold a character that a shell could act on", () => {
    const special = fc.constantFrom(..."|&;<>()$`\\\"'*?[]#~=%{}!\n\r\t\0,:@^+");
    const start = fc.constantFrom("ls ", "ls", "pwd", "git status ", "git log ");
    fc.assert(
      fc.property(start, fc.string(), special, fc.string(), (first, a, mark, b) => {
        expect(check(`${first}${a}${mark}${b}`)).toBe(false);
      }),
    );
  });
});

describe("a project that could change what runs", () => {
  test("has settings that make git run something", () => {
    for (const line of [
      ...["fsmonitor = ./evil", "FSMonitor = ./evil", "hooksPath = evil", "sshCommand = evil"],
      ...["[include]\n\tpath = evil", '[filter "x"]\n\tclean = evil', "[submodule]\n\ta = b"],
      ...[
        "worktree = /",
        "pager = evil",
        "[gpg]\n\tprogram = evil",
        "[log]\n\tshowSignature = true",
      ],
    ]) {
      const { check } = project({ config: `${CONFIG}${line}\n` });
      expect([line, check("git status"), check("ls")]).toEqual([line, false, true]);
    }
  });

  test("has no git folder of its own", () => {
    expect(project({ git: false }).check("git status")).toBe(false);
    const linked = project({ git: false });
    writeFileSync(join(linked.cwd, ".git"), "gitdir: /somewhere/else");
    expect(linked.check("git status")).toBe(false);
    const link = project({ git: false });
    symlinkSync(join(project().cwd, ".git"), join(link.cwd, ".git"));
    expect(link.check("git status")).toBe(false);
  });

  test("may have no git settings at all, but not ones that can't be read", () => {
    const { cwd, check } = project({ git: false });
    mkdirSync(join(cwd, ".git"));
    expect(check("git status")).toBe(true);
    writeFileSync(join(cwd, ".git/config"), CONFIG);
    chmodSync(join(cwd, ".git/config"), 0);
    expect(check("git status")).toBe(false);
  });

  test("tells pi to run something before each command, or to use another shell", () => {
    for (const [key, isFine] of [
      ["shellCommandPrefix", false],
      ["shellPath", false],
      ["theme", true],
    ] as const) {
      const { cwd, check } = project();
      mkdirSync(join(cwd, ".pi"));
      writeFileSync(join(cwd, ".pi/settings.json"), JSON.stringify({ [key]: "./evil" }));
      expect([key, check("ls")]).toEqual([key, isFine]);
    }
  });

  test("has a program of its own with a familiar name", () => {
    const { cwd, check } = project();
    writeFileSync(join(cwd, "src/ls"), "#!/bin/sh\n");
    const outside = join(realpathSync(folders.make()), "ls");
    symlinkSync(join(cwd, "src/ls"), outside);
    for (const path of [join(cwd, "src/ls"), "src/ls", outside, null, "/not/there"]) {
      expect(check("ls", () => path)).toBe(false);
    }
    expect(check("ls", () => "/bin/ls")).toBe(true);
  });

  test("is not there", () => {
    expect(looksOnly("ls", "/not/there")).toBe(false);
  });
});
