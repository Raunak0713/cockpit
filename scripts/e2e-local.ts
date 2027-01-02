// Proves that the whole daemon works: the real program, a fake agent and a phone that talks to it only
// over the network. Nothing touches the real home folder. Spec: PLAN.md M1-10.
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Phone } from "../packages/daemon/test/helpers/phone.ts";
import type { Approval, SessionResponse, StopResponse } from "../packages/protocol/src/index.ts";

const MAIN = resolve(import.meta.dir, "../packages/daemon/src/main.ts");
/** More than enough, also on a slow machine. */
const LIMIT_MS = 30_000;

function check(holds: boolean, what: string): void {
  if (!holds) throw new Error(`this does not hold: ${what}`);
}

/** Starts the real program. Resolves once it is ready. */
async function startDaemon(home: string) {
  const child = Bun.spawn([process.execPath, MAIN, "start"], {
    env: {
      PATH: process.env.PATH,
      ...{ COCKPIT_HOME: home, COCKPIT_PORT: "0", COCKPIT_FAKE_AGENT: "1" },
    },
    stderr: "pipe",
  });
  const decoder = new TextDecoder();
  let text = "";
  for await (const chunk of child.stderr) {
    text += decoder.decode(chunk, { stream: true });
    const port = /"ready","context":\{"port":(\d+)\}/.exec(text)?.[1];
    if (port) {
      const token = readFileSync(join(home, "admin.token"), "utf8").trim();
      return { child, base: `http://127.0.0.1:${port}`, token };
    }
  }
  throw new Error(`the daemon did not start: ${text}`);
}

type Running = Awaited<ReturnType<typeof startDaemon>>;

async function post<T>({ base, token }: Running, path: string, body: unknown = {}): Promise<T> {
  const response = await fetch(`${base}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  check(response.ok, `POST ${path} works (${response.status} ${text})`);
  return JSON.parse(text);
}

async function run(home: string): Promise<void> {
  const cwd = join(home, "shop");
  mkdirSync(cwd);
  writeFileSync(join(home, "config.json"), JSON.stringify({ repos: { roots: [cwd] } }));
  const marker = join(cwd, "cockpit-fake.txt");
  const ran = () => (existsSync(marker) ? readFileSync(marker, "utf8") : "");

  let daemon = await startDaemon(home);
  try {
    let phone = new Phone(daemon.base, daemon.token);
    await phone.connect();
    let count = 0;
    const send = (id: string, text: string, disposition = "auto") =>
      post(daemon, `/v1/sessions/${id}/messages`, {
        ...{ clientMsgId: `cm_${++count}`, text, disposition },
      });
    const status = (id: string) => phone.state.sessions[id]?.status;
    const items = (id: string) => phone.state.itemsBySession[id] ?? [];
    const says = (id: string, text: string) => items(id).some((item) => item.text === text);
    const question = async (id: string): Promise<Approval> => {
      const open = () =>
        Object.values(phone.state.approvals).find(
          (a) => a.sessionId === id && a.status === "pending",
        );
      await phone.until(open);
      const found = open();
      if (!found) throw new Error("there is no question");
      return found;
    };
    const answer = (approval: Approval, decision: string) =>
      post(daemon, `/v1/approvals/${approval.id}/resolve`, { decision });
    const step = (name: string) => console.log(`  ✓ ${name}`);

    const { session } = await post<SessionResponse>(daemon, "/v1/sessions", { agent: "pi", cwd });
    const { id } = session;
    await phone.until(() => status(id) === "idle");
    await phone.openSession(id);
    step("create");

    await send(id, "say one two three");
    await phone.until(() => says(id, "one two three") && status(id) === "idle");
    check(
      phone.frames.some((frame) => frame.type === "item_delta"),
      "text arrives while it is written",
    );
    step("stream");

    await send(id, "run it");
    const first = await question(id);
    check(ran() === "", "nothing runs before the answer");
    await answer(first, "allow_once");
    await phone.until(() => says(id, "That worked.") && status(id) === "idle");
    check(ran() === "the command\n", "the command ran once");
    step("approve");

    await send(id, "run it");
    await answer(await question(id), "deny");
    await phone.until(() => says(id, "I did not do it.") && status(id) === "idle");
    check(ran() === "the command\n", "a denied command does not run");
    step("deny");

    await send(id, `say ${"word ".repeat(20)}`);
    await phone.until(() => status(id) === "running");
    await send(id, "say steered", "steer");
    await phone.until(() => says(id, "say steered") && status(id) === "idle");
    step("steer");

    await send(id, "run it");
    await question(id);
    await send(id, "say later", "follow_up");
    const { clearedQueue } = await post<StopResponse>(daemon, `/v1/sessions/${id}/stop`);
    check(clearedQueue.join() === "say later", "stop returns what was queued");
    await phone.until(() => status(id) === "idle" && says(id, "Stopped"));
    check(ran() === "the command\n", "a stopped command does not run");
    step("stop");

    phone.drop();
    await send(id, "say while you were away");
    await phone.connect();
    await phone.until(() => says(id, "while you were away") && status(id) === "idle");
    check(phone.reloads === 0, "a short break is replayed");
    step("disconnect and resume");

    await send(id, "run it");
    const lost = await question(id);
    daemon.child.kill("SIGKILL");
    await daemon.child.exited;
    phone.drop();
    daemon = await startDaemon(home);
    phone = new Phone(daemon.base, daemon.token);
    await phone.connect();
    await phone.openSession(id);
    check(status(id) === "closed", "no session is stuck after a crash");
    check(Object.keys(phone.state.approvals).length === 0, "no question is left after a crash");
    check(
      items(id).at(-1)?.notice?.code === "restarted",
      "the timeline says that Cockpit restarted",
    );
    const late = await phone.get(`/v1/approvals/${lost.id}`);
    check(JSON.stringify(late).includes('"cancelled"'), "the old question is cancelled");
    check(ran() === "the command\n", "a crash never counts as a yes");
    await send(id, "say back again");
    await phone.until(() => says(id, "back again") && status(id) === "idle");
    step("crash and restart");

    daemon.child.kill("SIGTERM");
    check((await daemon.child.exited) === 0, "it stops cleanly");
    check(!existsSync(join(home, "daemon.lock")), "the lock is released");
    check(!existsSync(join(home, "admin.token")), "the token is gone");
    step("stop the daemon");
  } finally {
    daemon.child.kill("SIGKILL");
  }
}

const home = mkdtempSync(join(realpathSync(tmpdir()), "cockpit-e2e-"));
const started = performance.now();
const timer = setTimeout(() => {
  console.error(`✘ not done after ${LIMIT_MS / 1_000} seconds`);
  process.exit(1);
}, LIMIT_MS);
try {
  await run(home);
  console.log(`✔ the whole daemon works (${((performance.now() - started) / 1_000).toFixed(1)} s)`);
} catch (error) {
  console.error(`✘ ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  clearTimeout(timer);
  rmSync(home, { recursive: true, force: true });
}
