import { afterAll, describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { runCli, visible } from "../src/cli.ts";
import { type Daemon, type Env, type HostProcess, startDaemon, tokenPath } from "../src/daemon.ts";
import { banner } from "../src/version.ts";
import { quietLog, tempFolders } from "./helpers/samples.ts";

const folders = tempFolders();
const daemons: Daemon[] = [];
afterAll(async () => {
  await Promise.all(daemons.map((daemon) => daemon.stop()));
  folders.clean();
});

/** A terminal with its own home folder. */
function terminal() {
  const home = join(realpathSync(folders.make()), "home");
  const cwd = join(home, "code", "shop");
  mkdirSync(cwd, { recursive: true });
  writeFileSync(
    join(home, "config.json"),
    JSON.stringify({ repos: { roots: [join(home, "code")] } }),
  );
  const env: Env = { COCKPIT_HOME: home, COCKPIT_PORT: "0", COCKPIT_FAKE_AGENT: "1" };
  /** Runs one command, and returns everything it printed. */
  const run = async (...args: string[]) => {
    const lines: string[] = [];
    const errors: string[] = [];
    const code = await runCli(args, {
      env,
      // `start` must not take over the signals of the tests.
      host: { on: () => process, exit: () => undefined } as unknown as HostProcess,
      out: (line) => void lines.push(line),
      err: (line) => void errors.push(line),
    });
    return { code, out: lines.join("\n"), err: errors.join("\n") };
  };
  return { home, cwd, env, run };
}

async function start() {
  const shell = terminal();
  const daemon = await startDaemon(shell.env, quietLog().log);
  daemons.push(daemon);
  const { env } = shell;
  /** Runs `tail`. `line` resolves with the first line that matches, also an earlier one. */
  const tail = () => {
    const lines: string[] = [];
    const waiting = new Set<() => void>();
    const end = new AbortController();
    const code = runCli(["tail"], {
      ...{ env, signal: end.signal },
      err: (line) => void lines.push(line),
      out: (line) => {
        lines.push(line);
        for (const check of [...waiting]) check();
      },
    });
    const line = (pattern: RegExp) =>
      new Promise<RegExpExecArray>((resolve) => {
        const check = () => {
          const found = lines.map((text) => pattern.exec(text)).find((match) => match !== null);
          if (!found) return;
          waiting.delete(check);
          resolve(found);
        };
        waiting.add(check);
        check();
      });
    return { lines, line, code, end: () => end.abort() };
  };
  const create = async (prompt: string) => {
    const { out, err } = await shell.run("new", "pi", shell.cwd, ...prompt.split(" "));
    if (err) throw new Error(err);
    return out.split(" ")[0] ?? "";
  };
  /** Resolves once this many questions are open. */
  const waiting = async (count: number) => {
    while (!(await shell.run("status")).out.includes(`${count} questions waiting`)) {
      await Bun.sleep(5);
    }
  };
  return { ...shell, daemon, tail, create, waiting };
}

const FOLLOWING = /^Following Cockpit/;
const ALLOW = /cockpitd allow (\S+)/;

describe("without a daemon", () => {
  test.each(["status", "stop", "sessions", "tail", "audit", "allow a_1", "devices"])(
    "%s says that it is not running",
    async (command) => {
      const { code, out, err } = await terminal().run(...command.split(" "));
      expect([code, out]).toEqual([1, ""]);
      expect(err).toBe("Cockpit is not running. Start it with: bun run daemon");
    },
  );

  test("version, and help for everything else", async () => {
    const { run } = terminal();
    expect(await run("version")).toEqual({ code: 0, out: banner(), err: "" });
    const { code, out } = await run("help");
    expect(code).toBe(0);
    for (const name of ["start", "status", "stop", "sessions", "new", "send", "tail", "audit"]) {
      expect(out).toContain(`  ${name}`);
    }
    expect((await run()).out).toBe(out);
    for (const wrong of ["dance", "toString"]) {
      expect(await run(wrong)).toEqual({ code: 2, out: "", err: out });
    }
  });

  test.each([
    [["new", "pi"], "new <agent> <folder> [prompt]"],
    [["send", "s_1"], "send <session> <text>"],
    [["allow"], "allow <approval>"],
    [["deny"], "deny <approval> [reason]"],
    [["devices", "remove"], "devices [remove <id>]"],
    [["devices", "remove", "d_1", "d_2"], "devices [remove <id>]"],
    [["devices", "list", "d_1"], "devices [remove <id>]"],
    [["devices", "d_1"], "devices [remove <id>]"],
  ])("%p tells what is missing", async (args, usage) => {
    expect(await terminal().run(...args)).toEqual({
      ...{ code: 2, out: "", err: `Usage: cockpitd ${usage}` },
    });
  });
});

describe("with a daemon", () => {
  test("the example from the plan: new, tail, allow", async () => {
    const { run, tail, cwd, create, waiting } = await start();
    const id = await create("run the tests");
    await waiting(1);
    const { lines, line, code, end } = tail();
    const approval = (await line(ALLOW))[1] ?? "";
    expect(lines[0]).toBe(
      "[FAKE run the tests] needs you: Run a command: echo the command >> cockpit-fake.txt",
    );
    expect(existsSync(join(cwd, "cockpit-fake.txt"))).toBe(false);
    expect(await run("allow", approval)).toMatchObject({
      ...{ code: 0, out: "allow_once: Run a command: echo the command >> cockpit-fake.txt" },
    });
    await line(/\] idle$/);
    expect(readFileSync(join(cwd, "cockpit-fake.txt"), "utf8")).toBe("the command\n");
    expect(lines).toContain("[FAKE run the tests] answered: allow_once");
    expect(lines).toContain("[FAKE run the tests] That worked.");
    end();
    expect(await code).toBe(0);
    expect((await run("sessions")).out).toBe(`${id}  idle  pi  FAKE run the tests`);
    expect((await run("audit")).out).toMatch(
      /^\S+Z {2}approval\.allow_once by local {2}echo the command/,
    );
    expect((await run("allow", approval)).err).toBe("This was already answered.");
  });

  test("tail shows new sessions, messages, and when the daemon goes", async () => {
    const { run, tail, create, daemon } = await start();
    const { line, lines, code } = tail();
    await line(FOLLOWING);
    const id = await create("say one");
    await line(/^\[FAKE say one\] you: say one$/);
    await line(/^\[FAKE say one\] Done$/);
    expect(await run("send", id, "fail", "now")).toMatchObject({ code: 0, out: "Sent." });
    await line(/^\[FAKE say one\] error: The fake model refused\.$/);
    await daemon.stop();
    expect(await code).toBe(1);
    expect(lines.at(-1)).toBe("Cockpit has stopped.");
  });

  test("deny, with a reason or without", async () => {
    const { run, tail, create, cwd } = await start();
    const { line, end, code } = tail();
    await line(FOLLOWING);
    await create("two");
    const first = (await line(ALLOW))[1] ?? "";
    expect((await run("deny", first, "not", "now")).out).toStartWith("deny_with_message: ");
    await line(/You said: not now/);
    await create("run again");
    const open = (await line(/\[FAKE run again\] needs you/)).input;
    expect(open).toContain("needs you");
    expect((await run("audit", "1")).out).toContain("approval.deny_with_message by local");
    expect(existsSync(join(cwd, "cockpit-fake.txt"))).toBe(false);
    end();
    await code;
  });

  test("status", async () => {
    const { run, daemon, create } = await start();
    await create("say hi");
    const { code, out } = await run("status");
    expect(code).toBe(0);
    expect(out).toContain(`${banner()} is running (process ${process.pid}, port ${daemon.port})`);
    expect(out).toContain("1 sessions, 0 questions waiting");
    expect(out).toContain("pi: available (This is the fake agent.");
    expect(out).toContain("claude: not available (Cockpit can't use this agent yet.)");
  });

  test("mistakes are explained by the daemon", async () => {
    const { run, cwd } = await start();
    expect((await run("sessions")).out).toBe("No sessions yet.");
    expect((await run("new", "pi", "/")).err).toBe(
      "That folder is outside the ones Cockpit may use.",
    );
    expect((await run("new", "gpt", cwd)).err).toBe("That is not a valid session.");
    expect((await run("send", "../x", "hi")).err).toBe("This session is no longer available.");
    expect((await run("audit", "x")).err).toBe('"limit" must be a whole number.');
  });

  test("the token is private, changes on each start, and goes with the daemon", async () => {
    const { home, env, daemon } = await start();
    const path = tokenPath(home);
    const token = readFileSync(path, "utf8");
    expect(statSync(path).mode & 0o777).toBe(0o600);
    await daemon.stop();
    expect(existsSync(path)).toBe(false);
    const next = await startDaemon(env, quietLog().log);
    daemons.push(next);
    expect(readFileSync(path, "utf8")).not.toBe(token);
    const headers = { Authorization: `Bearer ${token.trim()}` };
    const old = await fetch(`http://127.0.0.1:${next.port}/v1/me`, { headers });
    expect(old.status).toBe(401);
  });
});

test("start runs it until stop ends it", async () => {
  const { env, run, home } = terminal();
  const main = join(import.meta.dir, "../src/main.ts");
  const child = Bun.spawn([process.execPath, main, "start"], {
    env: { PATH: process.env.PATH, ...env },
    stderr: "pipe",
  });
  const decoder = new TextDecoder();
  let log = "";
  for await (const chunk of child.stderr) {
    log += decoder.decode(chunk, { stream: true });
    if (log.includes('"ready"')) break;
  }
  expect((await run("status")).out).toContain(`process ${child.pid}`);
  expect(await run("start")).toMatchObject({
    ...{ code: 1, err: `Cockpit is already running (process ${child.pid}).` },
  });
  expect(await run("stop")).toEqual({ code: 0, out: "Cockpit has stopped.", err: "" });
  expect(await child.exited).toBe(0);
  expect(existsSync(tokenPath(home))).toBe(false);
});

test("nothing that an agent writes can change the terminal", () => {
  expect(visible("plain ünï 漢字")).toBe("plain ünï 漢字");
  expect(visible("a\u001b[2Jb\rc\nd")).toBe("a\\u{1b}[2Jb\\u{d}c\\nd");
  expect(visible("x\u202egpj.exe\u200b")).toBe("x\\u{202e}gpj.exe\\u{200b}");
});
