import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runCli } from "../src/cli.ts";
import { type Daemon, type Env, startDaemon } from "../src/daemon.ts";
import { type PairIo, pairPhone } from "../src/pair-cli.ts";
import type { PairingState } from "../src/pairing.ts";
import { quietLog, tempFolders } from "./helpers/samples.ts";

const folders = tempFolders();
const daemons: Daemon[] = [];
afterAll(async () => {
  await Promise.all(daemons.map((daemon) => daemon.stop()));
  folders.clean();
});

async function start(names: string[]) {
  const home = join(folders.make(), "home");
  mkdirSync(home);
  writeFileSync(join(home, "config.json"), JSON.stringify({ bind: { names } }));
  const env: Env = { COCKPIT_HOME: home, COCKPIT_PORT: "0" };
  const daemon = await startDaemon(env, quietLog().log);
  daemons.push(daemon);
  /** Runs `pair`, and lets a phone type the code as soon as it is shown. */
  const pair = async (deviceName: string, answer: string) => {
    const lines: string[] = [];
    const questions: string[] = [];
    let phone: Promise<Response> | undefined;
    const code = await runCli(["pair"], {
      env,
      out: (line) => {
        lines.push(line);
        const typed = /^ {2}Code {5}(\d{3} \d{3})$/.exec(line)?.[1];
        if (!typed) return;
        phone = fetch(`http://127.0.0.1:${daemon.port}/v1/pair/exchange`, {
          method: "POST",
          body: JSON.stringify({ code: typed, deviceName }),
        });
      },
      err: (line) => void lines.push(line),
      ask: async (question) => {
        questions.push(question);
        return answer;
      },
    });
    return { code, lines, questions, phone: await phone };
  };
  return { env, pair };
}

describe("cockpitd pair", () => {
  test.each(["y", " YES "])("%p lets the phone in", async (answer) => {
    const { pair } = await start(["My-Mac.example.ts.net"]);
    const { code, lines, questions, phone } = await pair("My iPhone", answer);
    expect(questions).toEqual(['Pair "My iPhone"? [y/N] ']);
    expect(lines).toContain("  Address  my-mac.example.ts.net");
    expect(lines.filter((line) => line.startsWith("\u001b[97;40m")).length).toBeGreaterThan(10);
    expect(lines.at(-1)).toBe('Paired "My iPhone".');
    expect([code, phone?.status]).toEqual([0, 200]);
  });

  test.each(["", "n", "maybe yes"])("%p keeps it out", async (answer) => {
    const { pair } = await start(["my-mac.example.ts.net"]);
    const { code, lines, phone } = await pair("My iPhone", answer);
    expect(lines.at(-1)).toBe('"My iPhone" was not paired.');
    expect([code, phone?.status]).toEqual([1, 403]);
  });

  test("a phone's name can't change the terminal", async () => {
    const { pair } = await start(["my-mac.example.ts.net"]);
    const { questions } = await pair("x\u001b[2J", "n");
    expect(questions).toEqual(['Pair "x\\u{1b}[2J"? [y/N] ']);
  });

  test("says what to do when the Mac has no name yet", async () => {
    const { pair } = await start([]);
    const { code, lines } = await pair("My iPhone", "y");
    expect(code).toBe(1);
    expect(lines.join()).toContain('Add its Tailscale name to "bind.names"');
  });

  test("needs a person: without a terminal, nobody is paired", async () => {
    const { env } = await start(["my-mac.example.ts.net"]);
    const child = Bun.spawn([process.execPath, join(import.meta.dir, "../src/main.ts"), "pair"], {
      ...{ env: { PATH: process.env.PATH, ...env }, stdin: "ignore", stderr: "pipe" },
    });
    expect(await new Response(child.stderr).text()).toContain("needs a person at a terminal");
    expect(await child.exited).toBe(1);
  });
});

describe("what goes wrong while it waits", () => {
  /** Plays the daemon: one state per look. */
  const play = async (states: PairingState[], answer: () => void = () => undefined) => {
    const lines: string[] = [];
    let questions = 0;
    const io: PairIo = {
      call: async <T>(method: string, path: string) => {
        if (path.endsWith("/answer")) return answer() as T;
        if (method === "POST") return { id: "p", token: "t", code: "012345", expiresAt: 1 } as T;
        return states.shift() as T;
      },
      out: (line) => void lines.push(line),
      ask: async () => {
        questions += 1;
        return "y";
      },
      visible: (text) => text,
      checkMs: 0,
    };
    const code = await pairPhone("https://x", io).catch((error: Error) => error.message);
    return { code, lines, questions };
  };
  const asking = (id: string): PairingState => ({
    ...{ status: "asking", ask: { id, deviceName: "Mine" } },
  });

  test("the code expires, or is ended", async () => {
    const open: PairingState = { status: "open" };
    expect((await play([open, open, { status: "expired" }])).code).toContain("has expired");
    expect((await play([open, { status: "cancelled" }])).code).toContain("Too many wrong codes");
  });

  test("a phone that hung up is not asked about twice, and the next one may try", async () => {
    let times = 0;
    const { code, lines, questions } = await play(
      [asking("a"), asking("a"), { status: "open" }, asking("b")],
      () => {
        times += 1;
        if (times === 1) throw new Error("That phone is no longer waiting.");
      },
    );
    expect([code, questions]).toEqual([0, 2]);
    expect(lines).toContain("That phone is no longer waiting.");
  });
});
