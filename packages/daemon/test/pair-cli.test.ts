import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { PairExchangeResponse } from "@cockpit/protocol";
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
  const run = async (...args: string[]) => {
    const lines: string[] = [];
    const print = (line: string) => void lines.push(line);
    const code = await runCli(args, { env, out: print, err: print });
    return { code, lines };
  };
  const visit = async (token: string) => {
    const headers = { Authorization: `Bearer ${token}` };
    return (await fetch(`http://127.0.0.1:${daemon.port}/v1/me`, { headers })).status;
  };
  return { env, pair, run, visit };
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

  test("regression: a real terminal shows the QR code once, and nothing else with it", async () => {
    const { env } = await start(["my-mac.example.ts.net"]);
    const decoder = new TextDecoder();
    let screen = "";
    const shown = Promise.withResolvers<void>();
    const terminal = new Bun.Terminal({
      ...{ cols: 120, rows: 60 },
      data: (_terminal, bytes) => {
        screen += decoder.decode(bytes, { stream: true });
        if (screen.includes("Press Ctrl+C to end.")) shown.resolve();
      },
    });
    // The bytes as they were printed. macOS makes "\r\n" of a line feed, and sometimes "\r\r\n".
    terminal.outputFlags = 0;
    const child = Bun.spawn([process.execPath, join(import.meta.dir, "../src/main.ts"), "pair"], {
      ...{ env: { PATH: process.env.PATH, ...env }, terminal },
    });
    await Promise.race([shown.promise, child.exited]);
    child.kill();
    await child.exited;
    terminal.close();

    const lines = screen.trimEnd().split("\n");
    const end = lines.indexOf("Or type this by hand:");
    expect(lines.slice(0, 2)).toEqual(["Scan this with Cockpit on your phone:", ""]);
    const qr = lines.slice(2, end - 1);
    expect(qr.length).toBeGreaterThan(10);
    const blocks = (line: string) => line.replace(/[█▀▄ ]+/, "blocks");
    expect(new Set(qr.map(blocks))).toEqual(new Set(["\u001b[97;40mblocks\u001b[0m"]));
    // Rows of one QR code are equally long.
    expect(new Set(qr.map((line) => line.length)).size).toBe(1);
    expect(lines.slice(end + 1)).toEqual([
      "  Address  my-mac.example.ts.net",
      expect.stringMatching(/^ {2}Code {5}\d{3} \d{3}$/),
      "",
      "Waiting for your phone. Press Ctrl+C to end.",
    ]);
  });
});

describe("cockpitd devices", () => {
  test("lists the paired phones, and removes only the one that is named", async () => {
    const { pair, run, visit } = await start(["my-mac.example.ts.net"]);
    expect(await run("devices")).toEqual({ code: 0, lines: ["No phones are paired."] });
    const logins: PairExchangeResponse[] = [];
    for (const name of ["Old iPhone", "x\u001b[2J"]) {
      logins.push((await (await pair(name, "y")).phone?.json()) as PairExchangeResponse);
    }
    const [old, mine] = logins;
    if (!old || !mine) throw new Error("both phones should be paired");
    expect(await visit(old.deviceToken)).toBe(200);

    const time = "\\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d";
    const mineRow = expect.stringMatching(
      new RegExp(`^${mine.device.id}  x\\\\u\\{1b\\}\\[2J  paired ${time}, never used$`),
    );
    const oldRow = expect.stringMatching(
      new RegExp(`^${old.device.id}  Old iPhone  paired ${time}, last used ${time}$`),
    );
    expect(await run("devices")).toEqual({ code: 0, lines: [mineRow, oldRow] });

    expect(await run("devices", "remove", old.device.id)).toEqual({
      ...{ code: 0, lines: ['Removed "Old iPhone". It has to pair again to come back.'] },
    });
    expect(await run("devices", "list")).toEqual({ code: 0, lines: [mineRow] });
    expect(await visit(old.deviceToken)).toBe(401);
    expect(await visit(mine.deviceToken)).toBe(200);
    expect(await run("devices", "remove", old.device.id)).toEqual({
      ...{ code: 1, lines: ["No paired phone has that ID. See: bun run cockpitd devices"] },
    });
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
